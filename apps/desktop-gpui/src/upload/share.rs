//! Creates, sends and deletes recordings through the Permanent Share API.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use cap_enc_ffmpeg::segmented_stream::{SegmentCompletedEvent, SegmentMediaType};
use cap_recording::upload_verification::{UploadVerification, VerifiedUploadReceipt};
use permanent_share_upload::{
    Client, Error, Finish, Options, Segment, Source, Track, Video, VideoState,
};

use super::queue::Confirmation;
use super::{CompletionRequirement, SegmentUploadManifest, build_video_meta};
use crate::auth;

/// Which parts of the recording Cap Infra already has. Lives next to the
/// recording, so a restart continues where the last upload stopped.
const PROGRESS_FILE: &str = "share-upload.json";
const GIVE_UP_AFTER: Duration = Duration::from_secs(3 * 60);
const CREATE_ATTEMPTS: u32 = 3;
/// Off until it has been tried with real recordings: the app sends the MP4 it
/// saves when recording stops instead of combining segments while recording.
const UPLOAD_WHILE_RECORDING: bool = false;
const WAITING: &str = "Waiting to upload";

/// The recording is fine and will go out once the network or the service is
/// back, so this never uses up the queue's retries.
pub(super) fn is_waiting(error: &str) -> bool {
    error.starts_with(WAITING)
}

fn describe(error: Error) -> String {
    match error {
        Error::Offline(detail) => format!("{WAITING}: {detail}"),
        Error::Refused { status: 402, .. } => {
            format!("{WAITING}: the video service is out of credit")
        }
        error => error.to_string(),
    }
}

fn client() -> Result<Client, String> {
    let (server, token) = auth::share_credentials();
    Client::new(&server, token).map_err(describe)
}

pub(super) async fn create(title: &str) -> Result<(String, String), String> {
    let client = client()?;
    let key = crate::store::new_uuid_v4();
    let mut attempt = 1;
    loop {
        match client.create_video(title, &key, "app").await {
            Ok(video) => return Ok((video.id, video.url)),
            Err(Error::Offline(error)) if attempt < CREATE_ATTEMPTS => {
                tracing::warn!(%error, attempt, "Could not create the link; trying again");
                tokio::time::sleep(Duration::from_millis(400)).await;
                attempt += 1;
            }
            Err(Error::SignedOut) => {
                return Err(
                    "Your session has expired. Please sign in again to use instant recording."
                        .into(),
                );
            }
            Err(error) => return Err(format!("Could not create the shareable link: {error}")),
        }
    }
}

pub(super) async fn delete(video_id: &str) -> Result<(), String> {
    client()?
        .delete_video(video_id)
        .await
        .map_err(|error| format!("Failed to delete instant recording: {error}"))
}

/// Sends the recording once it is saved on this Mac and `authorization` says
/// so, or with `UPLOAD_WHILE_RECORDING` its segments as they are finished.
pub(super) async fn send_segments(
    project: &Path,
    video_id: &str,
    events: flume::Receiver<SegmentCompletedEvent>,
    has_audio: bool,
    cancel: &AtomicBool,
    authorization: Option<CompletionRequirement>,
) -> Result<(), String> {
    let sent = Arc::new(Mutex::new(SegmentUploadManifest::default()));
    let recorded = events.clone();
    let (segments, source) = flume::unbounded();
    let convert = {
        let sent = sent.clone();
        async move {
            let mut known = HashSet::new();
            while let Ok(event) = events.recv_async().await {
                sent.lock()
                    .unwrap_or_else(|error| error.into_inner())
                    .record(&event);
                let segment = segment(event);
                if known.insert((segment.track, segment.index)) && segments.send(segment).is_err() {
                    break;
                }
            }
            drop(segments);
            std::future::pending::<()>().await;
        }
    };
    let content = project.join("content");
    let finish = async {
        if let Some(CompletionRequirement {
            permission,
            mut denied,
            expected_manifest,
        }) = authorization
        {
            tokio::select! {
                permission = permission => permission
                    .map_err(|_| Error::Local("Instant completion was not authorized".into()))?,
                _ = denied.wait_for(|denied| *denied) => return Err(Error::Cancelled),
            }
            let mut sent = sent
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .clone();
            sent.is_complete = true;
            let expected = expected_manifest
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .clone();
            if expected.is_some_and(|expected| expected != sent) {
                return Err(Error::Local(
                    "the sent segments do not match the saved recording".into(),
                ));
            }
        }
        measure(content).await
    };
    if !UPLOAD_WHILE_RECORDING {
        while let Ok(event) = recorded.recv_async().await {
            sent.lock()
                .unwrap_or_else(|error| error.into_inner())
                .record(&event);
        }
        let finish = finish.await.map_err(describe)?;
        let file = Source::File(project.join("content/output.mp4"));
        return send(project, video_id, file, cancel, async { Ok(finish) }).await;
    }
    drop(recorded);
    let source = Source::Segments {
        events: source,
        has_audio,
    };
    tokio::select! {
        result = send(project, video_id, source, cancel, finish) => result,
        () = convert => Err("The segment upload stopped early".into()),
    }
}

pub(super) async fn send_file(
    project: &Path,
    video_id: &str,
    file: PathBuf,
    cancel: &AtomicBool,
) -> Result<(), String> {
    let finish = measure(project.join("content"));
    send(project, video_id, Source::File(file), cancel, finish).await
}

async fn send(
    project: &Path,
    video_id: &str,
    source: Source,
    cancel: &AtomicBool,
    finish: impl Future<Output = Result<Finish, Error>>,
) -> Result<(), String> {
    let progress = project.join(PROGRESS_FILE);
    let options = Options {
        video_id,
        progress: &progress,
        restart: false,
        give_up_after: GIVE_UP_AFTER,
        cancel,
    };
    permanent_share_upload::upload(&client()?, options, source, finish)
        .await
        .map(|_| ())
        .map_err(describe)
}

async fn measure(content: PathBuf) -> Result<Finish, Error> {
    tokio::task::spawn_blocking(move || {
        crate::instant_integrity::require_uploadable(&content)?;
        let meta = build_video_meta(&content.join("output.mp4"))?;
        Ok::<_, String>(Finish {
            duration: meta.duration_in_secs,
            width: meta.width,
            height: meta.height,
        })
    })
    .await
    .map_err(|error| Error::Local(error.to_string()))?
    .map_err(Error::Local)
}

fn segment(event: SegmentCompletedEvent) -> Segment {
    Segment {
        track: match event.media_type {
            SegmentMediaType::Video => Track::Video,
            SegmentMediaType::Audio => Track::Audio,
        },
        index: if event.is_init { 0 } else { event.index },
        path: event.path,
    }
}

pub(super) async fn confirm(
    video_id: &str,
    verification: &UploadVerification,
) -> Result<Confirmation, String> {
    let video = match client()?.video(video_id).await {
        Err(Error::Refused { status: 404, .. }) => return Ok(Confirmation::DeletedOnWeb),
        result => result.map_err(describe)?,
    };
    Ok(confirmation(&video, verification))
}

fn confirmation(video: &Video, verification: &UploadVerification) -> Confirmation {
    use cap_recording::upload_verification::UploadArtifact;
    match video.state {
        VideoState::Waiting | VideoState::Processing => Confirmation::Pending,
        VideoState::Failed => Confirmation::ReuploadRequired,
        VideoState::Deleted => Confirmation::DeletedOnWeb,
        // `ready` means Cap Infra decoded the whole file and made it playable.
        // It does not repeat the size and length of a segment upload.
        VideoState::Ready => {
            let (file_size, duration) = match &verification.artifact {
                UploadArtifact::Mp4 {
                    file_size,
                    duration,
                    ..
                } => (*file_size, *duration),
                UploadArtifact::Segments { .. } => (1, 1.0),
            };
            Confirmation::Verified(VerifiedUploadReceipt {
                version: verification.version,
                video_id: video.id.clone(),
                artifact: verification.artifact.clone(),
                file_size,
                duration,
                has_audio: verification.required_audio,
                full_decode: true,
                required_audio_verified: verification.required_audio,
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(state: VideoState) -> Video {
        Video {
            id: "0123456789abcde".into(),
            url: "https://share.example/0123456789abcde".into(),
            title: "Test".into(),
            state,
            error: None,
        }
    }

    #[test]
    fn only_a_ready_video_lets_the_local_copy_go() {
        for verification in [
            UploadVerification::segments(b"manifest", true),
            UploadVerification::mp4(4096, 12.5, false, "\"0123456789abcde\"".into()).unwrap(),
        ] {
            let Confirmation::Verified(receipt) =
                confirmation(&video(VideoState::Ready), &verification)
            else {
                panic!("a ready video is verified");
            };
            verification
                .verified_receipt(
                    "0123456789abcde",
                    &serde_json::json!({
                        "success": true, "status": "verified", "verification": receipt
                    }),
                )
                .unwrap()
                .unwrap();
            for state in [VideoState::Waiting, VideoState::Processing] {
                assert!(matches!(
                    confirmation(&video(state), &verification),
                    Confirmation::Pending
                ));
            }
            assert!(matches!(
                confirmation(&video(VideoState::Failed), &verification),
                Confirmation::ReuploadRequired
            ));
            assert!(matches!(
                confirmation(&video(VideoState::Deleted), &verification),
                Confirmation::DeletedOnWeb
            ));
        }
    }

    #[test]
    fn network_and_credit_trouble_wait_but_refusals_do_not() {
        assert!(is_waiting(&describe(Error::Offline("timed out".into()))));
        assert!(is_waiting(&describe(Error::Refused {
            status: 402,
            code: "insufficient_credit".into()
        })));
        assert!(!is_waiting(&describe(Error::Refused {
            status: 403,
            code: "forbidden".into()
        })));
        assert!(!is_waiting(&describe(Error::SignedOut)));
    }
}
