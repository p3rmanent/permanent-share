use permanent_share_upload::{Combiner, Segment, Track};
use std::{
    io::Write,
    path::{Path, PathBuf},
    process::Command,
};

fn segment(track: Track, index: u32) -> Segment {
    let folder = match track {
        Track::Video => "display",
        Track::Audio => "audio",
    };
    let name = match index {
        0 => "init.mp4".to_string(),
        index => format!("segment_{index:03}.m4s"),
    };
    Segment {
        track,
        index,
        path: Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/fixtures")
            .join(folder)
            .join(name),
    }
}

fn combine(order: &[(Track, u32)], has_audio: bool) -> std::io::Result<Vec<u8>> {
    let mut combiner = Combiner::new(has_audio);
    let mut out = Vec::new();
    for (track, index) in order {
        combiner.push(&segment(*track, *index))?;
        while combiner.write_next(&mut out)? {}
    }
    combiner.finish();
    while combiner.write_next(&mut out)? {}
    Ok(out)
}

fn track(track: Track) -> Vec<(Track, u32)> {
    let folder = segment(track, 0).path.parent().unwrap().to_path_buf();
    let media = std::fs::read_dir(folder)
        .unwrap()
        .flatten()
        .filter(|entry| entry.path().extension().is_some_and(|kind| kind == "m4s"))
        .count() as u32;
    (0..=media).map(|index| (track, index)).collect()
}

#[derive(Debug, PartialEq)]
struct Piece {
    track: u32,
    sequence: u32,
    start: u64,
}

fn number(data: &[u8]) -> u64 {
    data.iter()
        .fold(0, |value, byte| value << 8 | u64::from(*byte))
}

fn walk<'a>(data: &'a [u8], visit: &mut dyn FnMut(&[u8], &'a [u8])) {
    let mut rest = data;
    while !rest.is_empty() {
        let size = number(&rest[..4]) as usize;
        let (item, next) = rest.split_at(size);
        visit(&item[4..8], &item[8..]);
        rest = next;
    }
}

fn pieces(data: &[u8]) -> (Vec<String>, Vec<Piece>) {
    let mut names = Vec::new();
    let mut found = Vec::new();
    walk(data, &mut |name, body| {
        names.push(String::from_utf8_lossy(name).into_owned());
        if name == b"moof" {
            let mut piece = Piece {
                track: 0,
                sequence: 0,
                start: 0,
            };
            walk(body, &mut |name, body| match name {
                b"mfhd" => piece.sequence = number(&body[4..8]) as u32,
                b"traf" => walk(body, &mut |name, body| match name {
                    b"tfhd" => piece.track = number(&body[4..8]) as u32,
                    b"tfdt" => piece.start = number(&body[4..12]),
                    _ => {}
                }),
                _ => {}
            });
            found.push(piece);
        }
    });
    (names, found)
}

#[test]
fn both_tracks_share_one_header_and_run_in_time_order() {
    let order = [track(Track::Video), track(Track::Audio)].concat();
    let data = combine(&order, true).unwrap();
    let (names, pieces) = pieces(&data);

    assert_eq!(&names[..2], ["ftyp", "moov"]);
    assert_eq!(names.iter().filter(|name| *name == "moov").count(), 1);
    assert!(names[2..].chunks(2).all(|pair| pair == ["moof", "mdat"]));
    assert_eq!(pieces.len(), order.len() - 2);
    assert!(
        pieces
            .iter()
            .enumerate()
            .all(|(index, piece)| piece.sequence as usize == index + 1)
    );
    let seconds = |piece: &Piece| {
        piece.start as f64
            / match piece.track {
                1 => 15_360.0,
                2 => 48_000.0,
                other => panic!("unexpected track {other}"),
            }
    };
    assert!(
        pieces
            .windows(2)
            .all(|pair| seconds(&pair[0]) <= seconds(&pair[1]))
    );
}

#[test]
fn the_bytes_do_not_depend_on_the_order_segments_arrive_in() {
    let video = track(Track::Video);
    let audio = track(Track::Audio);
    let expected = combine(&[video.clone(), audio.clone()].concat(), true).unwrap();
    assert_eq!(
        combine(&[audio.clone(), video.clone()].concat(), true).unwrap(),
        expected
    );
    let mut mixed = Vec::new();
    for index in 0..video.len().max(audio.len()) {
        mixed.extend(audio.get(index));
        mixed.extend(video.get(index));
    }
    assert_eq!(combine(&mixed, true).unwrap(), expected);
}

#[test]
fn what_was_written_while_recording_is_a_prefix_of_the_finished_file() {
    let order = [track(Track::Video), track(Track::Audio)].concat();
    let whole = combine(&order, true).unwrap();
    let mut combiner = Combiner::new(true);
    let mut written = Vec::new();
    for (track, index) in order {
        combiner.push(&segment(track, index)).unwrap();
        while combiner.write_next(&mut written).unwrap() {}
        assert!(whole.starts_with(&written));
    }
    assert!(written.len() > whole.len() / 2);
}

#[test]
fn a_recording_without_sound_has_one_track() {
    let data = combine(&track(Track::Video), false).unwrap();
    let (_, pieces) = pieces(&data);
    assert!(pieces.iter().all(|piece| piece.track == 1));
    assert_eq!(pieces.len(), track(Track::Video).len() - 1);
}

#[test]
fn gaps_missing_sound_and_damage_are_errors() {
    assert!(combine(&[(Track::Video, 0), (Track::Video, 2)], false).is_err());
    assert!(combine(&track(Track::Video), true).is_err());
    assert!(combine(&[(Track::Audio, 0)], false).is_err());

    let damaged = tempfile::NamedTempFile::new().unwrap();
    let whole = std::fs::read(segment(Track::Video, 1).path).unwrap();
    damaged
        .as_file()
        .write_all(&whole[..whole.len() - 1])
        .unwrap();
    let mut combiner = Combiner::new(false);
    combiner.push(&segment(Track::Video, 0)).unwrap();
    assert!(
        combiner
            .push(&Segment {
                track: Track::Video,
                index: 1,
                path: damaged.path().to_path_buf(),
            })
            .is_err()
    );
}

fn packets(path: &Path, stream: &str) -> Vec<String> {
    let output = Command::new("ffprobe")
        .args(["-v", "error", "-select_streams", stream])
        .args(["-show_entries", "packet=pts_time,dts_time,size,data_hash"])
        .args(["-show_data_hash", "md5", "-of", "csv=p=0"])
        .arg(path)
        .output()
        .unwrap();
    assert!(output.status.success());
    assert!(
        output.stderr.is_empty(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout)
        .unwrap()
        .lines()
        .map(str::to_string)
        .collect()
}

/// Every packet ffmpeg reads from the combined file must be the packet it
/// reads from the recorder's own track, with the same bytes at the same time.
#[test]
#[ignore = "needs ffprobe"]
fn ffmpeg_reads_the_same_packets_as_from_the_separate_tracks() {
    let folder = tempfile::tempdir().unwrap();
    let write = |name: &str, data: Vec<u8>| -> PathBuf {
        let path = folder.path().join(name);
        std::fs::write(&path, data).unwrap();
        path
    };
    let both = write(
        "both.mp4",
        combine(&[track(Track::Video), track(Track::Audio)].concat(), true).unwrap(),
    );
    for (track_kind, stream) in [(Track::Video, "v"), (Track::Audio, "a")] {
        let alone: Vec<u8> = track(track_kind)
            .into_iter()
            .flat_map(|(kind, index)| std::fs::read(segment(kind, index).path).unwrap())
            .collect();
        let expected = packets(&write("alone.mp4", alone), stream);
        assert!(expected.len() > 50);
        assert_eq!(packets(&both, stream), expected);
    }
}
