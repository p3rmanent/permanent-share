//! Joins the recorder's separate video and audio segments into one growing
//! fragmented MP4: a single `moov` with both tracks, then `moof`/`mdat` pairs
//! ordered by start time.
//!
//! The order depends only on the segments, never on when they arrived, so the
//! bytes are identical every time they are built from the same local files.
//! Resuming an upload relies on that.

use std::{
    collections::VecDeque,
    io,
    ops::Range,
    path::{Path, PathBuf},
};

const VIDEO_TRACK_ID: u32 = 1;
const AUDIO_TRACK_ID: u32 = 2;
const TFHD_BASE_DATA_OFFSET: u32 = 0x1;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Track {
    Video,
    Audio,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Segment {
    pub track: Track,
    /// 0 is the initialization segment, media starts at 1.
    pub index: u32,
    pub path: PathBuf,
}

struct Fragment {
    path: PathBuf,
    range: Range<usize>,
    source_offset: u64,
    start: u64,
}

#[derive(Default)]
struct TrackState {
    init: Option<Vec<u8>>,
    timescale: u32,
    next_index: u32,
    last_start: Option<u64>,
    pending: VecDeque<Fragment>,
}

pub struct Combiner {
    video: TrackState,
    audio: Option<TrackState>,
    header_written: bool,
    finished: bool,
    sequence: u32,
    written: u64,
}

fn invalid(message: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message.into())
}

fn u32_at(data: &[u8], offset: usize) -> io::Result<u32> {
    data.get(offset..offset + 4)
        .and_then(|bytes| bytes.try_into().ok())
        .map(u32::from_be_bytes)
        .ok_or_else(|| invalid("MP4 box is too short"))
}

fn u64_at(data: &[u8], offset: usize) -> io::Result<u64> {
    data.get(offset..offset + 8)
        .and_then(|bytes| bytes.try_into().ok())
        .map(u64::from_be_bytes)
        .ok_or_else(|| invalid("MP4 box is too short"))
}

fn put(data: &mut [u8], offset: usize, value: &[u8]) -> io::Result<()> {
    data.get_mut(offset..offset + value.len())
        .ok_or_else(|| invalid("MP4 box is too short"))?
        .copy_from_slice(value);
    Ok(())
}

#[derive(Debug, Clone)]
struct Mp4Box {
    kind: [u8; 4],
    range: Range<usize>,
    body: Range<usize>,
}

fn boxes(data: &[u8], range: Range<usize>) -> io::Result<Vec<Mp4Box>> {
    let mut found = Vec::new();
    let mut offset = range.start;
    while offset < range.end {
        let size = u32_at(data, offset)? as u64;
        let kind = data
            .get(offset + 4..offset + 8)
            .and_then(|bytes| bytes.try_into().ok())
            .ok_or_else(|| invalid("MP4 box is too short"))?;
        let (header, size) = match size {
            0 => (8, (range.end - offset) as u64),
            1 => (16, u64_at(data, offset + 8)?),
            size => (8, size),
        };
        let end = usize::try_from(size)
            .ok()
            .filter(|size| *size >= header)
            .and_then(|size| offset.checked_add(size))
            .filter(|end| *end <= range.end)
            .ok_or_else(|| invalid("MP4 box runs past the end of its file"))?;
        found.push(Mp4Box {
            kind,
            range: offset..end,
            body: offset + header..end,
        });
        offset = end;
    }
    Ok(found)
}

fn child(data: &[u8], parent: &Mp4Box, kind: &[u8; 4]) -> io::Result<Mp4Box> {
    boxes(data, parent.body.clone())?
        .into_iter()
        .find(|item| &item.kind == kind)
        .ok_or_else(|| {
            invalid(format!(
                "MP4 has no {} box",
                String::from_utf8_lossy(kind.as_slice())
            ))
        })
}

fn top_level(data: &[u8], kind: &[u8; 4]) -> io::Result<Mp4Box> {
    child(
        data,
        &Mp4Box {
            kind: *b"file",
            range: 0..data.len(),
            body: 0..data.len(),
        },
        kind,
    )
}

fn track_timescale(init: &[u8]) -> io::Result<u32> {
    let trak = child(init, &top_level(init, b"moov")?, b"trak")?;
    let mdhd = child(init, &child(init, &trak, b"mdia")?, b"mdhd")?;
    let version_1 = init.get(mdhd.body.start) == Some(&1);
    let timescale = u32_at(init, mdhd.body.start + if version_1 { 20 } else { 12 })?;
    if timescale == 0 {
        return Err(invalid("MP4 track has no timescale"));
    }
    Ok(timescale)
}

fn wrap(kind: &[u8; 4], body: &[u8]) -> io::Result<Vec<u8>> {
    let size = u32::try_from(body.len() + 8).map_err(|_| invalid("MP4 box is too large"))?;
    let mut data = Vec::with_capacity(body.len() + 8);
    data.extend_from_slice(&size.to_be_bytes());
    data.extend_from_slice(kind);
    data.extend_from_slice(body);
    Ok(data)
}

fn track_header(init: &[u8], track_id: u32) -> io::Result<Vec<u8>> {
    let trak = child(init, &top_level(init, b"moov")?, b"trak")?;
    let tkhd = child(init, &trak, b"tkhd")?;
    let version_1 = init.get(tkhd.body.start) == Some(&1);
    let id = tkhd.body.start + if version_1 { 20 } else { 12 } - trak.range.start;
    let mut data = init[trak.range].to_vec();
    put(&mut data, id, &track_id.to_be_bytes())?;
    Ok(data)
}

fn track_defaults(init: &[u8], track_id: u32) -> io::Result<Vec<u8>> {
    let trex = child(
        init,
        &child(init, &top_level(init, b"moov")?, b"mvex")?,
        b"trex",
    )?;
    let id = trex.body.start + 4 - trex.range.start;
    let mut data = init[trex.range].to_vec();
    put(&mut data, id, &track_id.to_be_bytes())?;
    Ok(data)
}

fn header(video: &[u8], audio: Option<&[u8]>) -> io::Result<Vec<u8>> {
    let mut data = video[top_level(video, b"ftyp")?.range].to_vec();
    let mvhd = child(video, &top_level(video, b"moov")?, b"mvhd")?;
    let mut movie = video[mvhd.range].to_vec();
    let next_track_id = movie.len() - 4;
    put(
        &mut movie,
        next_track_id,
        &(AUDIO_TRACK_ID + 1).to_be_bytes(),
    )?;
    let mut defaults = track_defaults(video, VIDEO_TRACK_ID)?;
    movie.extend(track_header(video, VIDEO_TRACK_ID)?);
    if let Some(audio) = audio {
        movie.extend(track_header(audio, AUDIO_TRACK_ID)?);
        defaults.extend(track_defaults(audio, AUDIO_TRACK_ID)?);
    }
    movie.extend(wrap(b"mvex", &defaults)?);
    data.extend(wrap(b"moov", &movie)?);
    Ok(data)
}

fn fragment_start(data: &[u8], moof: &Mp4Box) -> io::Result<u64> {
    let tfdt = child(data, &child(data, moof, b"traf")?, b"tfdt")?;
    if data.get(tfdt.body.start) == Some(&1) {
        u64_at(data, tfdt.body.start + 4)
    } else {
        u32_at(data, tfdt.body.start + 4).map(u64::from)
    }
}

fn fragments(path: &Path, data: &[u8]) -> io::Result<Vec<Fragment>> {
    let mut found: Vec<Fragment> = Vec::new();
    let mut waiting: Option<(usize, u64)> = None;
    for item in boxes(data, 0..data.len())? {
        match &item.kind {
            b"moof" => {
                if waiting.is_some() {
                    return Err(invalid("MP4 fragment has no media"));
                }
                waiting = Some((item.range.start, fragment_start(data, &item)?));
            }
            b"mdat" => {
                let (offset, start) = waiting
                    .take()
                    .ok_or_else(|| invalid("MP4 media has no fragment header"))?;
                found.push(Fragment {
                    path: path.to_path_buf(),
                    range: offset..item.range.end,
                    source_offset: offset as u64,
                    start,
                });
            }
            _ if waiting.is_some() => {
                return Err(invalid("MP4 fragment header is not followed by its media"));
            }
            _ => {}
        }
    }
    if waiting.is_some() || found.is_empty() {
        return Err(invalid("MP4 segment has no complete fragment"));
    }
    Ok(found)
}

impl Combiner {
    pub fn new(has_audio: bool) -> Self {
        Self {
            video: TrackState::default(),
            audio: has_audio.then(TrackState::default),
            header_written: false,
            finished: false,
            sequence: 0,
            written: 0,
        }
    }

    pub fn push(&mut self, segment: &Segment) -> io::Result<()> {
        let data = std::fs::read(&segment.path)?;
        let track = match segment.track {
            Track::Video => &mut self.video,
            Track::Audio => self
                .audio
                .as_mut()
                .ok_or_else(|| invalid("Audio arrived for a recording without sound"))?,
        };
        if segment.index != track.next_index {
            return Err(invalid(format!(
                "Expected {:?} segment {} but got {}",
                segment.track, track.next_index, segment.index
            )));
        }
        if segment.index == 0 {
            track.timescale = track_timescale(&data)?;
            track.init = Some(data);
        } else {
            let found = fragments(&segment.path, &data)?;
            for fragment in &found {
                if track.last_start.is_some_and(|last| fragment.start < last) {
                    return Err(invalid("MP4 fragments go back in time"));
                }
                track.last_start = Some(fragment.start);
            }
            track.pending.extend(found);
        }
        track.next_index += 1;
        Ok(())
    }

    /// Every segment has been pushed, so nothing waits for the other track.
    pub fn finish(&mut self) {
        self.finished = true;
    }

    /// Appends one more piece of the file, or returns `false` when more
    /// segments are needed first.
    pub fn write_next(&mut self, out: &mut Vec<u8>) -> io::Result<bool> {
        if !self.header_written {
            let Some(video) = &self.video.init else {
                return Ok(false);
            };
            let audio = match &self.audio {
                Some(audio) => match &audio.init {
                    Some(init) => Some(init.as_slice()),
                    None if self.finished => {
                        return Err(invalid("The recording's sound is missing"));
                    }
                    None => return Ok(false),
                },
                None => None,
            };
            let data = header(video, audio)?;
            self.written += data.len() as u64;
            out.extend(data);
            self.header_written = true;
            return Ok(true);
        }
        let Some((fragment, track_id)) = self.next_fragment() else {
            return Ok(false);
        };
        let data = self.rewrite(&fragment, track_id)?;
        self.written += data.len() as u64;
        out.extend(data);
        Ok(true)
    }

    fn next_fragment(&mut self) -> Option<(Fragment, u32)> {
        let audio_first = match &self.audio {
            None => false,
            Some(audio) => match (self.video.pending.front(), audio.pending.front()) {
                (Some(video), Some(sound)) => {
                    u128::from(sound.start) * u128::from(self.video.timescale)
                        < u128::from(video.start) * u128::from(audio.timescale)
                }
                _ if !self.finished => return None,
                (None, _) => true,
                (_, None) => false,
            },
        };
        if audio_first {
            let fragment = self.audio.as_mut()?.pending.pop_front()?;
            Some((fragment, AUDIO_TRACK_ID))
        } else {
            Some((self.video.pending.pop_front()?, VIDEO_TRACK_ID))
        }
    }

    fn rewrite(&mut self, fragment: &Fragment, track_id: u32) -> io::Result<Vec<u8>> {
        use io::{Read, Seek};
        let mut file = std::fs::File::open(&fragment.path)?;
        file.seek(io::SeekFrom::Start(fragment.source_offset))?;
        let mut data = vec![0; fragment.range.len()];
        file.read_exact(&mut data)?;

        self.sequence += 1;
        let moof = boxes(&data, 0..data.len())?
            .into_iter()
            .next()
            .ok_or_else(|| invalid("MP4 fragment is empty"))?;
        for item in boxes(&data, moof.body)? {
            match &item.kind {
                b"mfhd" => put(
                    &mut data,
                    item.body.start + 4,
                    &self.sequence.to_be_bytes(),
                )?,
                b"traf" => {
                    let tfhd = child(&data, &item, b"tfhd")?.body.start;
                    put(&mut data, tfhd + 4, &track_id.to_be_bytes())?;
                    if u32_at(&data, tfhd)? & TFHD_BASE_DATA_OFFSET != 0 {
                        let base = u64_at(&data, tfhd + 8)?
                            .checked_sub(fragment.source_offset)
                            .ok_or_else(|| invalid("MP4 fragment points outside its segment"))?
                            + self.written;
                        put(&mut data, tfhd + 8, &base.to_be_bytes())?;
                    }
                }
                _ => {}
            }
        }
        Ok(data)
    }
}
