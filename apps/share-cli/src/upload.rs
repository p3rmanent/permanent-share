use std::{
    os::unix::fs::FileExt,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

use futures::{StreamExt, TryStreamExt, stream};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{
    api::{Client, Failure, UploadAccess, Video, pause_before},
    config,
    media::{self, VideoInfo},
};

const SMALLEST_PART: u64 = 8 * 1024 * 1024;
const MOST_PARTS: u64 = 5_000;
const LARGEST_FILE: u64 = 36_000_000_000;
const PARTS_AT_ONCE: usize = 4;
const PART_TIMEOUT: Duration = Duration::from_secs(180);
const PART_TRIES: u32 = 6;

#[derive(Serialize, Deserialize, Clone)]
struct Part {
    #[serde(rename = "partNumber")]
    number: u32,
    etag: String,
    size: u64,
}

#[derive(Serialize, Deserialize, Default)]
struct Progress {
    client_key: String,
    video_id: Option<String>,
    cap_video_id: Option<String>,
    upload_id: Option<String>,
    part_size: u64,
    parts: Vec<Part>,
}

impl Progress {
    fn load(path: &Path) -> Self {
        std::fs::read(path)
            .ok()
            .and_then(|body| serde_json::from_slice(&body).ok())
            .unwrap_or_else(Self::fresh)
    }

    fn fresh() -> Self {
        Self {
            client_key: format!("cli-{}", uuid::Uuid::new_v4()),
            ..Self::default()
        }
    }

    fn save(&self, path: &Path) -> Result<(), String> {
        let body = serde_json::to_vec(self).map_err(|error| error.to_string())?;
        config::write_private(path, &body)
    }
}

fn identity(path: &Path, server: &str) -> Result<String, String> {
    let metadata = std::fs::metadata(path)
        .map_err(|error| format!("Could not open {}: {error}", path.display()))?;
    let modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |time| time.as_nanos());
    let mut hash = Sha256::new();
    hash.update(server.as_bytes());
    hash.update([0]);
    hash.update(path.as_os_str().as_encoded_bytes());
    hash.update([0]);
    hash.update(format!("{}:{modified}", metadata.len()));
    Ok(format!("{:x}", hash.finalize())[..32].to_string())
}

fn part_size(length: u64) -> u64 {
    SMALLEST_PART.max(length.div_ceil(MOST_PARTS))
}

fn missing_parts(length: u64, size: u64, done: &[Part]) -> Vec<(u32, u64, u64)> {
    (0..length.div_ceil(size))
        .map(|index| {
            let start = index * size;
            (index as u32 + 1, start, size.min(length - start))
        })
        .filter(|(number, _, length)| {
            !done
                .iter()
                .any(|part| part.number == *number && part.size == *length)
        })
        .collect()
}

pub struct Request {
    pub file: PathBuf,
    pub title: Option<String>,
    pub yes: bool,
    pub wait: Duration,
}

pub struct Shared {
    pub video: Video,
    pub info: VideoInfo,
}

pub async fn share(client: &Client, request: Request) -> Result<Shared, String> {
    let source = std::fs::canonicalize(&request.file)
        .map_err(|error| format!("Could not open {}: {error}", request.file.display()))?;
    let id = identity(&source, &config::server()?)?;
    let title = request.title.as_deref().map(str::trim).map_or_else(
        || {
            source
                .file_stem()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default()
        },
        str::to_string,
    );
    crate::confirm(
        request.yes,
        &format!(
            "Upload {} as \"{title}\"? Anyone with the link can watch it",
            source.display()
        ),
    )?;
    client.me().await?;
    let prepared = {
        let (source, id) = (source.clone(), id.clone());
        tokio::task::spawn_blocking(move || media::prepare(&source, &id))
            .await
            .map_err(|error| error.to_string())??
    };
    let state_file = config::home()?.join("uploads").join(format!("{id}.json"));
    let mut progress = Progress::load(&state_file);
    let mut video = None;
    if let Some(id) = &progress.video_id {
        match client.video(id).await {
            Ok(found) if !matches!(found.state.as_str(), "deleted" | "failed") => {
                video = Some(found);
            }
            Ok(_) => progress = Progress::fresh(),
            Err(failure) if failure.is(404) => progress = Progress::fresh(),
            Err(failure) => return Err(failure.into()),
        }
    }
    let video = match video {
        Some(found) if request.title.is_some() && found.title != title => {
            client.rename(&found.id, &title).await?
        }
        Some(found) => found,
        None => {
            progress.save(&state_file)?;
            let created = client.create(&title, &progress.client_key).await?;
            progress.video_id = Some(created.id.clone());
            progress.save(&state_file)?;
            client.video(&created.id).await?
        }
    };
    if video.state == "waiting" {
        eprintln!("Uploading. The link is already {}", video.url);
        send(
            client,
            &video.id,
            &prepared.file,
            &prepared.info,
            &mut progress,
            &state_file,
        )
        .await?;
        client
            .uploaded(
                &video.id,
                json!({
                    "durationSeconds": prepared.info.seconds,
                    "width": prepared.info.width,
                    "height": prepared.info.height,
                }),
            )
            .await?;
    }
    let video = wait_until_ready(client, &video.id, request.wait).await?;
    match video.state.as_str() {
        "ready" => {
            let _ = std::fs::remove_file(&state_file);
            if prepared.converted {
                let _ = std::fs::remove_file(&prepared.file);
            }
        }
        "failed" | "deleted" => {
            return Err(format!(
                "The video could not be processed ({}). {}",
                video.error.as_deref().unwrap_or(&video.state),
                video.url
            ));
        }
        _ => {}
    }
    Ok(Shared {
        video,
        info: prepared.info,
    })
}

async fn wait_until_ready(client: &Client, id: &str, wait: Duration) -> Result<Video, String> {
    let started = Instant::now();
    loop {
        let video = client.video(id).await?;
        if !matches!(video.state.as_str(), "waiting" | "processing") || started.elapsed() >= wait {
            return Ok(video);
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

async fn send(
    client: &Client,
    video_id: &str,
    file: &Path,
    info: &VideoInfo,
    progress: &mut Progress,
    state_file: &Path,
) -> Result<(), String> {
    let source = Arc::new(std::fs::File::open(file).map_err(|error| error.to_string())?);
    let length = source.metadata().map_err(|error| error.to_string())?.len();
    if length > LARGEST_FILE {
        return Err("The file is larger than 36 GB".to_string());
    }
    let mut starts = 0;
    loop {
        starts += 1;
        match send_once(
            client, video_id, &source, length, info, progress, state_file,
        )
        .await
        {
            Ok(()) => return Ok(()),
            Err(failure)
                if starts < 4
                    && (failure.is(401)
                        || failure.is(403)
                        || failure.is(404)
                        || failure.is(409)
                        || failure.code == "parts_mismatch") =>
            {
                tracing::warn!(code = %failure.code, "Opening the upload again");
                if failure.is(404) || failure.code == "parts_mismatch" {
                    progress.upload_id = None;
                    progress.parts.clear();
                }
            }
            Err(failure) => {
                return Err(format!(
                    "{}. Run the same command again to continue where it stopped",
                    describe(failure)
                ));
            }
        }
    }
}

fn describe(failure: Failure) -> String {
    if failure.is(402) {
        "The video account has run out of credit. Tell the person who manages Permanent Share"
            .to_string()
    } else {
        failure.into()
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Opened {
    upload_id: String,
}

async fn send_once(
    client: &Client,
    video_id: &str,
    source: &Arc<std::fs::File>,
    length: u64,
    info: &VideoInfo,
    progress: &mut Progress,
    state_file: &Path,
) -> Result<(), Failure> {
    let local = |code: String| Failure {
        status: Some(reqwest::StatusCode::IM_A_TEAPOT),
        code,
    };
    let access = client.open_upload(video_id).await?;
    let opened: Opened = client
        .cap(
            &access,
            "initiate",
            json!({ "contentType": "video/mp4", "contentLength": length }),
        )
        .await?;
    let size = part_size(length);
    if progress.upload_id.as_deref() != Some(&opened.upload_id)
        || progress.cap_video_id.as_deref() != Some(&access.cap_video_id)
        || progress.part_size != size
    {
        progress.parts.clear();
    }
    progress.upload_id = Some(opened.upload_id.clone());
    progress.cap_video_id = Some(access.cap_video_id.clone());
    progress.part_size = size;
    progress.save(state_file).map_err(local)?;

    let total = length.div_ceil(size);
    let missing = missing_parts(length, size, &progress.parts);
    if !missing.is_empty() && !progress.parts.is_empty() {
        eprintln!(
            "Continuing: {} of {total} parts are there",
            progress.parts.len()
        );
    }
    let mut sending = stream::iter(missing)
        .map(|part| send_part(client, &access, &opened.upload_id, source.clone(), part))
        .buffer_unordered(PARTS_AT_ONCE);
    while let Some(part) = sending.try_next().await? {
        progress.parts.push(part);
        progress.save(state_file).map_err(local)?;
        if total > 4 {
            eprintln!("Part {} of {total}", progress.parts.len());
        }
    }
    drop(sending);
    progress.parts.sort_by_key(|part| part.number);
    client
        .cap::<Value>(
            &access,
            "complete",
            json!({
                "uploadId": opened.upload_id,
                "parts": progress.parts,
                "durationInSecs": info.seconds,
                "width": info.width,
                "height": info.height,
            }),
        )
        .await?;
    Ok(())
}

#[derive(Deserialize)]
struct SignedParts {
    parts: Vec<Signed>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Signed {
    presigned_url: String,
}

async fn send_part(
    client: &Client,
    access: &UploadAccess,
    upload_id: &str,
    source: Arc<std::fs::File>,
    (number, start, length): (u32, u64, u64),
) -> Result<Part, Failure> {
    let body = tokio::task::spawn_blocking(move || {
        let mut bytes = vec![0; length as usize];
        source.read_exact_at(&mut bytes, start).map(|()| bytes)
    })
    .await
    .map_err(std::io::Error::other)
    .and_then(|read| read)
    .map_err(|error| Failure {
        status: Some(reqwest::StatusCode::IM_A_TEAPOT),
        code: format!("the file could not be read: {error}"),
    })?;
    let mut attempt = 0;
    loop {
        let signed: SignedParts = client
            .cap(
                access,
                "presign-part",
                json!({ "uploadId": upload_id, "partNumbers": [number] }),
            )
            .await?;
        let Some(signed) = signed.parts.first() else {
            return Err(Failure {
                status: Some(reqwest::StatusCode::IM_A_TEAPOT),
                code: "no_address_for_the_part".to_string(),
            });
        };
        let sent = client
            .http
            .put(&signed.presigned_url)
            .timeout(PART_TIMEOUT)
            .body(body.clone())
            .send()
            .await;
        let failure = match sent {
            Ok(response) => {
                let status = response.status();
                let etag = response
                    .headers()
                    .get(reqwest::header::ETAG)
                    .and_then(|value| value.to_str().ok());
                match etag {
                    Some(etag) if status.is_success() => {
                        return Ok(Part {
                            number,
                            etag: etag.to_string(),
                            size: length,
                        });
                    }
                    _ => Failure {
                        status: Some(status),
                        code: "part_refused".to_string(),
                    },
                }
            }
            Err(error) => Failure {
                status: None,
                code: if error.is_timeout() {
                    "part_timed_out"
                } else {
                    "part_connection_failed"
                }
                .to_string(),
            },
        };
        attempt += 1;
        if attempt >= PART_TRIES || failure.is(404) {
            return Err(failure);
        }
        tracing::warn!(part = number, attempt, code = %failure.code, "Sending the part again");
        tokio::time::sleep(pause_before(attempt)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parts_cover_the_file_and_resume_skips_finished_ones() {
        let length = SMALLEST_PART * 2 + 5;
        let all = missing_parts(length, SMALLEST_PART, &[]);
        assert_eq!(all.iter().map(|part| part.2).sum::<u64>(), length);
        assert_eq!(all.last().unwrap(), &(3, SMALLEST_PART * 2, 5));
        let done = [Part {
            number: 2,
            etag: "x".to_string(),
            size: SMALLEST_PART,
        }];
        let left: Vec<u32> = missing_parts(length, SMALLEST_PART, &done)
            .iter()
            .map(|part| part.0)
            .collect();
        assert_eq!(left, [1, 3]);
    }

    #[test]
    fn huge_files_stay_under_the_part_limit() {
        assert_eq!(part_size(10), SMALLEST_PART);
        assert!(LARGEST_FILE.div_ceil(part_size(LARGEST_FILE)) <= MOST_PARTS);
    }
}
