mod server;

use permanent_share_upload::{
    Client, Error, Finish, Options, Segment, Source, Track, Video, VideoState, upload,
    upload::PART_SIZE,
};
use server::{Server, TOKEN, VIDEO};
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

const FINISH: Finish = Finish {
    duration: 12.0,
    width: 2560,
    height: 1440,
};
const SEGMENT_BYTES: usize = 3 * 1024 * 1024;

fn boxed(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    [&(body.len() as u32 + 8).to_be_bytes()[..], kind, body].concat()
}

/// A recording big enough for several parts: real initialization segments,
/// then fragments with filler for media.
fn record(folder: &Path, count: u32) -> Vec<Segment> {
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let mut segments = Vec::new();
    for (track, name, second, size) in [
        (Track::Video, "display", 15_360_u32, SEGMENT_BYTES),
        (Track::Audio, "audio", 48_000, 32 * 1024),
    ] {
        let directory = folder.join(name);
        std::fs::create_dir_all(&directory).unwrap();
        let init = directory.join("init.mp4");
        std::fs::copy(fixtures.join(name).join("init.mp4"), &init).unwrap();
        segments.push(Segment {
            track,
            index: 0,
            path: init,
        });
        for index in 1..=count {
            let start = u64::from((index - 1) * 2 * second);
            let traf = [
                boxed(b"tfhd", &[0, 2, 0, 0, 0, 0, 0, 1]),
                boxed(b"tfdt", &[&[1, 0, 0, 0][..], &start.to_be_bytes()].concat()),
            ]
            .concat();
            let moof = [
                boxed(b"mfhd", &[[0; 4], index.to_be_bytes()].concat()),
                boxed(b"traf", &traf),
            ]
            .concat();
            let media: Vec<u8> = (0..size)
                .map(|byte| (byte as u32).wrapping_mul(index.wrapping_add(31)) as u8)
                .collect();
            let path = directory.join(format!("segment_{index:03}.m4s"));
            std::fs::write(
                &path,
                [boxed(b"moof", &moof), boxed(b"mdat", &media)].concat(),
            )
            .unwrap();
            segments.push(Segment { track, index, path });
        }
    }
    segments.sort_by_key(|segment| segment.index);
    segments
}

struct Recording {
    folder: tempfile::TempDir,
    segments: Vec<Segment>,
    cancel: AtomicBool,
}

impl Recording {
    fn new(count: u32) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let segments = record(folder.path(), count);
        Self {
            folder,
            segments,
            cancel: AtomicBool::new(false),
        }
    }

    fn progress(&self) -> PathBuf {
        self.folder.path().join("share-upload.json")
    }

    async fn send(
        &self,
        server: &Server,
        events: flume::Receiver<Segment>,
        restart: bool,
    ) -> Result<Video, Error> {
        let progress = self.progress();
        upload(
            &client(server),
            Options {
                video_id: VIDEO,
                progress: &progress,
                restart,
                give_up_after: Duration::from_millis(1500),
                cancel: &self.cancel,
            },
            Source::Segments {
                events,
                has_audio: true,
            },
            async { Ok(FINISH) },
        )
        .await
    }

    async fn send_saved(&self, server: &Server, restart: bool) -> Result<Video, Error> {
        self.send(server, queued(&self.segments), restart).await
    }

    fn expected(&self) -> Vec<u8> {
        let mut combiner = permanent_share_upload::Combiner::new(true);
        let mut data = Vec::new();
        for segment in &self.segments {
            combiner.push(segment).unwrap();
        }
        combiner.finish();
        while combiner.write_next(&mut data).unwrap() {}
        data
    }
}

fn client(server: &Server) -> Client {
    Client::new(&server.url(), || Some(TOKEN.to_string())).unwrap()
}

fn queued(segments: &[Segment]) -> flume::Receiver<Segment> {
    let (sender, receiver) = flume::unbounded();
    for segment in segments {
        sender.send(segment.clone()).unwrap();
    }
    receiver
}

#[tokio::test(flavor = "multi_thread")]
async fn a_saved_recording_arrives_whole() {
    let server = Server::start().await;
    let recording = Recording::new(6);
    let video = recording.send_saved(&server, false).await.unwrap();
    assert_eq!(video.state, VideoState::Processing);
    let expected = recording.expected();
    assert_eq!(server.stored().unwrap(), expected);
    assert_eq!(server.puts().len(), expected.len().div_ceil(PART_SIZE));
    assert_eq!(server.finish(), Some((12.0, 2560, 1440)));
}

#[tokio::test(flavor = "multi_thread")]
async fn parts_leave_while_the_recording_is_still_running() {
    let server = Server::start().await;
    let recording = Recording::new(6);
    let (sender, receiver) = flume::unbounded();
    let last = recording.segments.len() - 2;
    let sending = recording.send(&server, receiver, false);
    let recorder = async {
        for segment in &recording.segments[..last] {
            sender.send(segment.clone()).unwrap();
        }
        server.wait_for_puts(2).await;
        assert!(server.stored().is_none());
        for segment in &recording.segments[last..] {
            sender.send(segment.clone()).unwrap();
        }
        drop(sender);
    };
    let (video, ()) = tokio::join!(sending, recorder);
    video.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_quit_or_crash_resumes_with_only_the_missing_parts() {
    let server = Server::start().await;
    let recording = Recording::new(8);
    let progress = recording.progress();
    let (sender, receiver) = flume::unbounded();
    for segment in &recording.segments[..12] {
        sender.send(segment.clone()).unwrap();
    }
    tokio::select! {
        _ = recording.send(&server, receiver, false) => panic!("the recording has not ended"),
        () = server.wait_for_saved(&progress, 2) => {}
    }
    drop(sender);
    let before = server.puts();

    recording.send_saved(&server, false).await.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
    let after = server.puts();
    let again = after[before.len()..]
        .iter()
        .filter(|part| **part <= 2)
        .count();
    assert_eq!(again, 0, "parts sent before the crash were sent again");
}

#[tokio::test(flavor = "multi_thread")]
async fn losing_the_network_while_recording_only_delays_the_upload() {
    let server = Server::start().await;
    let recording = Recording::new(8);
    let (sender, receiver) = flume::unbounded();
    let sending = recording.send(&server, receiver, false);
    let recorder = async {
        for segment in &recording.segments[..8] {
            sender.send(segment.clone()).unwrap();
        }
        server.wait_for_puts(1).await;
        server.set_online(false);
        for segment in &recording.segments[8..] {
            sender.send(segment.clone()).unwrap();
        }
        server.wait_for_refused(6).await;
        server.set_online(true);
        drop(sender);
    };
    let (video, ()) = tokio::join!(sending, recorder);
    video.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
}

#[tokio::test(flavor = "multi_thread")]
async fn offline_after_the_recording_hands_the_retry_back_and_then_resumes() {
    let server = Server::start().await;
    let recording = Recording::new(6);
    server.set_online(false);
    let error = recording.send_saved(&server, false).await.unwrap_err();
    assert!(matches!(error, Error::Offline(_)), "{error:?}");
    server.set_online(true);
    recording.send_saved(&server, false).await.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
}

#[tokio::test(flavor = "multi_thread")]
async fn broken_connections_and_expired_tokens_recover() {
    let server = Server::start().await;
    server.break_next_puts(3);
    server.expire_tokens_after(1);
    let recording = Recording::new(6);
    recording.send_saved(&server, false).await.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
    assert!(server.grants() > 1);
}

#[tokio::test(flavor = "multi_thread")]
async fn an_upload_that_vanished_is_sent_again_from_the_start() {
    let server = Server::start().await;
    let recording = Recording::new(6);
    let (sender, receiver) = flume::unbounded();
    let sending = recording.send(&server, receiver, false);
    let recorder = async {
        for segment in &recording.segments[..8] {
            sender.send(segment.clone()).unwrap();
        }
        server.wait_for_puts(1).await;
        server.forget_upload();
        for segment in &recording.segments[8..] {
            sender.send(segment.clone()).unwrap();
        }
        drop(sender);
    };
    let (video, ()) = tokio::join!(sending, recorder);
    video.unwrap();
    assert_eq!(server.stored().unwrap(), recording.expected());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_changed_recording_replaces_the_parts_that_differ() {
    let server = Server::start().await;
    let recording = Recording::new(6);
    let progress = recording.progress();
    let (sender, receiver) = flume::unbounded();
    for segment in &recording.segments[..10] {
        sender.send(segment.clone()).unwrap();
    }
    tokio::select! {
        _ = recording.send(&server, receiver, false) => panic!("the recording has not ended"),
        () = server.wait_for_saved(&progress, 2) => {}
    }
    let saved = std::fs::read_to_string(&progress).unwrap();
    let mut saved: serde_json::Value = serde_json::from_str(&saved).unwrap();
    saved["parts"]["2"]["sha256"] = "different".into();
    std::fs::write(&progress, saved.to_string()).unwrap();
    let before = server.puts().len();
    recording.send_saved(&server, false).await.unwrap();
    assert!(server.puts()[before..].contains(&2));
    assert!(!server.puts()[before..].contains(&1));
    assert_eq!(server.stored().unwrap(), recording.expected());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_finished_upload_is_only_reported_after_a_crash() {
    let server = Server::start().await;
    let recording = Recording::new(4);
    server.lose_uploaded_report();
    let error = recording.send_saved(&server, false).await.unwrap_err();
    assert!(matches!(error, Error::Offline(_)), "{error:?}");
    server.accept_uploaded_report();
    let puts = server.puts().len();
    let grants = server.grants();
    let video = recording.send_saved(&server, false).await.unwrap();
    assert_eq!(video.state, VideoState::Processing);
    assert_eq!(server.puts().len(), puts);
    assert_eq!(server.grants(), grants);

    let video = recording.send_saved(&server, false).await.unwrap();
    assert_eq!(video.state, VideoState::Processing);
    assert_eq!(server.puts().len(), puts);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_recording_that_could_not_be_saved_is_never_published() {
    let server = Server::start().await;
    let recording = Recording::new(3);
    let progress = recording.progress();
    let result = upload(
        &client(&server),
        Options {
            video_id: VIDEO,
            progress: &progress,
            restart: false,
            give_up_after: Duration::from_secs(1),
            cancel: &recording.cancel,
        },
        Source::Segments {
            events: queued(&recording.segments),
            has_audio: true,
        },
        async { Err(Error::Local("disk full".into())) },
    )
    .await;
    assert_eq!(result.unwrap_err(), Error::Local("disk full".into()));
    assert!(server.stored().is_none());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_finished_file_is_sent_as_it_is() {
    let server = Server::start().await;
    let recording = Recording::new(1);
    let path = recording.folder.path().join("output.mp4");
    let data: Vec<u8> = (0..PART_SIZE * 2 + 17).map(|byte| byte as u8).collect();
    std::fs::write(&path, &data).unwrap();
    let progress = recording.progress();
    upload(
        &client(&server),
        Options {
            video_id: VIDEO,
            progress: &progress,
            restart: false,
            give_up_after: Duration::from_secs(1),
            cancel: &recording.cancel,
        },
        Source::File(path),
        async { Ok(FINISH) },
    )
    .await
    .unwrap();
    assert_eq!(server.stored().unwrap(), data);
}

#[tokio::test(flavor = "multi_thread")]
async fn signing_out_and_cancelling_stop_at_once() {
    let server = Server::start().await;
    let recording = Recording::new(3);
    let signed_out = Client::new(&server.url(), || Some("other".into())).unwrap();
    assert_eq!(signed_out.me().await.unwrap_err(), Error::SignedOut);
    let nobody = Client::new(&server.url(), || None).unwrap();
    assert_eq!(nobody.me().await.unwrap_err(), Error::SignedOut);
    recording.cancel.store(true, Ordering::Release);
    assert_eq!(
        recording.send_saved(&server, false).await.unwrap_err(),
        Error::Cancelled
    );
}
