//! Sends one recording to Cap Infra in fixed-size parts and tells our server
//! when it is complete.
//!
//! Every part except the last is exactly [`PART_SIZE`] bytes, cut from a byte
//! stream that is rebuilt identically from the recording's files. A resumed
//! upload walks the same stream again and only sends the parts Cap Infra does
//! not have yet.

use crate::{
    Client, Combiner, Error, Segment, Video, VideoState,
    api::{Grant, refusal},
    state::{SentPart, UploadProgress},
};
use bytes::Bytes;
use futures_util::{StreamExt, stream::FuturesUnordered};
use reqwest::{StatusCode, header};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    future::Future,
    io::{self, Read},
    path::{Path, PathBuf},
    pin::pin,
    sync::{
        Mutex, MutexGuard, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use tokio::time::Instant;

pub const PART_SIZE: usize = 5 * 1024 * 1024;
const PARTS_AT_ONCE: usize = 4;
const SIGN_AT_ONCE: u32 = 10;
const MAX_PARTS: u32 = 6_867;
const SIGNED_FOR: Duration = Duration::from_secs(45 * 60);
const STEP_TIMEOUT: Duration = Duration::from_secs(8);
const COMPLETE_TIMEOUT: Duration = Duration::from_secs(45);
const BODY_CHUNK: usize = 64 * 1024;
/// After this long without a byte moving, the same part is also sent on a
/// second connection and the first one to finish wins.
const HEDGE_AFTER: Duration = Duration::from_secs(8);
const STALLED_AFTER: Duration = Duration::from_secs(40);
const FIRST_RETRY: Duration = Duration::from_millis(250);
const LAST_RETRY: Duration = Duration::from_secs(8);
const FRESH_UPLOADS: u32 = 3;

pub enum Source {
    /// Segments as the recorder finishes them. The channel closing means the
    /// recording has ended.
    Segments {
        events: flume::Receiver<Segment>,
        has_audio: bool,
    },
    File(PathBuf),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Finish {
    pub duration: f64,
    pub width: u32,
    pub height: u32,
}

pub struct Options<'a> {
    pub video_id: &'a str,
    /// Where to remember which parts Cap Infra already has.
    pub progress: &'a Path,
    /// Throw away what was uploaded before and start over.
    pub restart: bool,
    /// How long to go without progress once the recording has ended before
    /// handing the retry back to the caller. While recording it never gives up.
    pub give_up_after: Duration,
    pub cancel: &'a AtomicBool,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|error| error.into_inner())
}

fn local(error: io::Error) -> Error {
    Error::Local(error.to_string())
}

fn is_code(error: &Error, expected: &str) -> bool {
    matches!(error, Error::Refused { code, .. } if code == expected)
}

/// `finish` resolves once the recording is safely saved on this Mac. Nothing
/// is published before that.
pub async fn upload(
    client: &Client,
    options: Options<'_>,
    source: Source,
    finish: impl Future<Output = Result<Finish, Error>>,
) -> Result<Video, Error> {
    let mut progress = if options.restart {
        UploadProgress {
            video_id: options.video_id.to_string(),
            ..UploadProgress::default()
        }
    } else {
        UploadProgress::load(options.progress, options.video_id)
    };
    let worker = Worker {
        client,
        options: &options,
        source: &source,
        ended_at: OnceLock::new(),
        last_progress: Mutex::new(Instant::now()),
        grant: Mutex::new(None),
        renewing: tokio::sync::Mutex::new(()),
        urls: Mutex::new(HashMap::new()),
    };
    let mut finish = pin!(finish);
    if !progress.upload_id.is_empty() {
        let video = worker
            .retry("check", || client.video(options.video_id))
            .await?;
        match video.state {
            VideoState::Processing | VideoState::Ready | VideoState::Deleted => return Ok(video),
            // Asking for a new token now would make the server drop the
            // finished upload, so only report it.
            VideoState::Waiting if progress.completed => {
                let info = finish.await?;
                return worker
                    .retry("uploaded", || client.uploaded(options.video_id, &info))
                    .await;
            }
            VideoState::Waiting | VideoState::Failed => {}
        }
    }

    let mut finished = None;
    let mut seen = Vec::new();
    for fresh in 0..FRESH_UPLOADS {
        let restart = options.restart && fresh == 0;
        worker.open(&mut progress, restart).await?;
        let sent = worker.send_all(&mut progress, &mut seen).await;
        let result = match sent {
            Ok(parts) => {
                let info = match finished {
                    Some(info) => info,
                    None => {
                        let info = finish.as_mut().await?;
                        finished = Some(info);
                        info
                    }
                };
                worker.complete(&mut progress, parts, &info).await
            }
            Err(error) => Err(error),
        };
        match result {
            Err(error)
                if ["upload_not_found", "parts_mismatch", "file_removed"]
                    .iter()
                    .any(|code| is_code(&error, code)) =>
            {
                tracing::warn!(%error, "Cap Infra no longer has this upload; sending it again");
                progress = progress.emptied();
                progress.save(options.progress).map_err(local)?;
            }
            Err(error) => return Err(error),
            Ok(()) => {
                let info = finished.ok_or(Error::Cancelled)?;
                return worker
                    .retry("uploaded", || client.uploaded(options.video_id, &info))
                    .await;
            }
        }
    }
    Err(Error::Offline(
        "Cap Infra dropped the upload several times".into(),
    ))
}

struct Worker<'a> {
    client: &'a Client,
    options: &'a Options<'a>,
    source: &'a Source,
    ended_at: OnceLock<Instant>,
    last_progress: Mutex<Instant>,
    grant: Mutex<Option<Grant>>,
    renewing: tokio::sync::Mutex<()>,
    urls: Mutex<HashMap<u32, (String, Instant)>>,
}

struct Pieces {
    source: PieceSource,
    buffer: Vec<u8>,
    closed: bool,
    ended: bool,
}

enum PieceSource {
    Segments {
        combiner: Box<Combiner>,
        replay: std::vec::IntoIter<Segment>,
    },
    File(std::fs::File),
}

impl Pieces {
    /// Moves bytes that need no waiting into the buffer until one part is full.
    fn fill(&mut self) -> io::Result<()> {
        while self.buffer.len() < PART_SIZE && !self.ended {
            match &mut self.source {
                PieceSource::Segments { combiner, replay } => {
                    if combiner.write_next(&mut self.buffer)? {
                        continue;
                    }
                    if self.closed {
                        self.ended = true;
                        return Ok(());
                    }
                    let Some(segment) = replay.next() else {
                        return Ok(());
                    };
                    combiner.push(&segment)?;
                }
                PieceSource::File(file) => {
                    let wanted = (PART_SIZE - self.buffer.len()) as u64;
                    let read = file.by_ref().take(wanted).read_to_end(&mut self.buffer)?;
                    self.ended = read == 0;
                }
            }
        }
        Ok(())
    }

    fn take_part(&mut self) -> Option<Bytes> {
        if self.buffer.len() >= PART_SIZE {
            let rest = self.buffer.split_off(PART_SIZE);
            return Some(std::mem::replace(&mut self.buffer, rest).into());
        }
        (self.ended && !self.buffer.is_empty()).then(|| std::mem::take(&mut self.buffer).into())
    }
}

impl Worker<'_> {
    fn check_cancelled(&self) -> Result<(), Error> {
        if self.options.cancel.load(Ordering::Acquire) {
            Err(Error::Cancelled)
        } else {
            Ok(())
        }
    }

    fn progressed(&self) {
        *lock(&self.last_progress) = Instant::now();
    }

    fn gives_up(&self) -> bool {
        let ended = match self.source {
            Source::Segments { events, .. } => events.is_disconnected(),
            Source::File(_) => true,
        };
        ended && {
            let ended_at = *self.ended_at.get_or_init(Instant::now);
            let since = ended_at.max(*lock(&self.last_progress));
            since.elapsed() >= self.options.give_up_after
        }
    }

    fn token(&self) -> Result<Grant, Error> {
        lock(&self.grant).clone().ok_or(Error::Cancelled)
    }

    async fn retry<T, F: Future<Output = Result<T, Error>>>(
        &self,
        step: &str,
        mut run: impl FnMut() -> F,
    ) -> Result<T, Error> {
        let mut delay = FIRST_RETRY;
        loop {
            self.check_cancelled()?;
            let error = match run().await {
                Err(Error::Offline(error)) => error,
                other => {
                    if other.is_ok() {
                        self.progressed();
                    }
                    self.check_cancelled()?;
                    return other;
                }
            };
            if self.gives_up() {
                return Err(Error::Offline(error));
            }
            tracing::warn!(step, %error, "Upload step failed; trying again");
            tokio::time::sleep(delay).await;
            delay = (delay * 2).min(LAST_RETRY);
        }
    }

    async fn open(&self, progress: &mut UploadProgress, restart: bool) -> Result<(), Error> {
        let grant = self
            .retry("grant", || {
                self.client.grant(self.options.video_id, restart)
            })
            .await?;
        if grant.cap_video_id != progress.cap_video_id {
            *progress = progress.emptied();
            progress.cap_video_id = grant.cap_video_id.clone();
        }
        *lock(&self.grant) = Some(grant);
        lock(&self.urls).clear();

        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Initiated {
            upload_id: String,
        }
        let initiated: Initiated = self
            .cap("initiate", json!({ "contentType": "video/mp4" }))
            .await?;
        if initiated.upload_id != progress.upload_id {
            progress.parts.clear();
            progress.upload_id = initiated.upload_id;
        }
        progress.save(self.options.progress).map_err(local)
    }

    async fn cap<T: DeserializeOwned>(&self, step: &str, body: Value) -> Result<T, Error> {
        self.retry(step, || self.cap_once(step, &body)).await
    }

    async fn cap_once<T: DeserializeOwned>(&self, step: &str, body: &Value) -> Result<T, Error> {
        let mut grant = self.token()?;
        let mut renewed = false;
        loop {
            let response = self
                .client
                .http
                .post(format!("{}/{step}", grant.upload_url))
                .timeout(if step == "complete" {
                    COMPLETE_TIMEOUT
                } else {
                    STEP_TIMEOUT
                })
                .bearer_auth(&grant.token)
                .json(body)
                .send()
                .await?;
            if response.status().is_success() {
                return Ok(response.json().await?);
            }
            if response.status() == StatusCode::UNAUTHORIZED && !renewed {
                renewed = true;
                grant = self.renew(&grant).await?;
                continue;
            }
            return Err(match refusal(response).await {
                error if is_code(&error, "completion_in_progress") => {
                    Error::Offline("Cap Infra is still completing the upload".into())
                }
                error => error,
            });
        }
    }

    /// Parts are sent side by side, so they notice an expired token together.
    /// Only the first one asks for a new token; the others take that one.
    async fn renew(&self, expired: &Grant) -> Result<Grant, Error> {
        let _renewing = self.renewing.lock().await;
        let mut grant = self.token()?;
        if grant.token == expired.token {
            grant = self.client.grant(self.options.video_id, false).await?;
            *lock(&self.grant) = Some(grant.clone());
        }
        if grant.cap_video_id != expired.cap_video_id {
            return Err(Error::Refused {
                status: 404,
                code: "upload_not_found".into(),
            });
        }
        Ok(grant)
    }

    async fn send_all(
        &self,
        progress: &mut UploadProgress,
        seen: &mut Vec<Segment>,
    ) -> Result<u32, Error> {
        let mut pieces = Pieces {
            source: match self.source {
                Source::Segments { has_audio, .. } => PieceSource::Segments {
                    combiner: Box::new(Combiner::new(*has_audio)),
                    replay: seen.clone().into_iter(),
                },
                Source::File(path) => PieceSource::File(std::fs::File::open(path).map_err(local)?),
            },
            buffer: Vec::with_capacity(PART_SIZE * 2),
            closed: false,
            ended: false,
        };
        let mut sending = FuturesUnordered::new();
        let mut last = 0;
        loop {
            self.check_cancelled()?;
            while sending.len() < PARTS_AT_ONCE {
                pieces.fill().map_err(local)?;
                let Some(data) = pieces.take_part() else {
                    break;
                };
                last += 1;
                let number = last;
                let sha256 = hex::encode(Sha256::digest(&data));
                let known = progress.parts.get(&number);
                if known.is_some_and(|part| part.sha256 == sha256 && part.size == data.len() as u64)
                {
                    continue;
                }
                let upload_id = progress.upload_id.clone();
                sending.push(async move {
                    let size = data.len() as u64;
                    let etag = self.send_part(&upload_id, number, data).await?;
                    Ok::<_, Error>((number, SentPart { etag, size, sha256 }))
                });
            }
            if pieces.ended && pieces.buffer.is_empty() && sending.is_empty() {
                break;
            }
            let waits_for_segment =
                sending.len() < PARTS_AT_ONCE && !pieces.closed && !pieces.ended;
            tokio::select! {
                Some(sent) = sending.next(), if !sending.is_empty() => {
                    let (number, part) = sent?;
                    progress.parts.insert(number, part);
                    progress.save(self.options.progress).map_err(local)?;
                }
                segment = next_segment(self.source), if waits_for_segment => {
                    let PieceSource::Segments { combiner, .. } = &mut pieces.source else {
                        continue;
                    };
                    match segment {
                        Some(segment) => {
                            combiner.push(&segment).map_err(local)?;
                            seen.push(segment);
                        }
                        None => {
                            combiner.finish();
                            pieces.closed = true;
                        }
                    }
                }
            }
        }
        if last == 0 {
            return Err(Error::Local("the recording is empty".into()));
        }
        Ok(last)
    }

    async fn part_url(&self, upload_id: &str, number: u32) -> Result<String, Error> {
        let signed = |urls: &HashMap<u32, (String, Instant)>| {
            urls.get(&number)
                .filter(|(_, at)| at.elapsed() < SIGNED_FOR)
                .map(|(url, _)| url.clone())
        };
        if let Some(url) = signed(&lock(&self.urls)) {
            return Ok(url);
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Part {
            part_number: u32,
            presigned_url: String,
        }
        #[derive(Deserialize)]
        struct Signed {
            parts: Vec<Part>,
        }
        let numbers: Vec<u32> = (number..number.saturating_add(SIGN_AT_ONCE))
            .take_while(|number| *number <= MAX_PARTS)
            .collect();
        let answer: Signed = self
            .cap_once(
                "presign-part",
                &json!({ "uploadId": upload_id, "partNumbers": numbers }),
            )
            .await?;
        let now = Instant::now();
        let mut urls = lock(&self.urls);
        urls.extend(
            answer
                .parts
                .into_iter()
                .map(|part| (part.part_number, (part.presigned_url, now))),
        );
        signed(&urls).ok_or_else(|| Error::Offline("Cap Infra did not sign the part".into()))
    }

    async fn send_part(&self, upload_id: &str, number: u32, data: Bytes) -> Result<String, Error> {
        let etag = self
            .retry("part", || async {
                let url = self.part_url(upload_id, number).await?;
                let result = self.put_hedged(&url, &data).await;
                if result.is_err() {
                    lock(&self.urls).remove(&number);
                }
                result
            })
            .await?;
        lock(&self.urls).remove(&number);
        Ok(etag)
    }

    async fn put_hedged(&self, url: &str, data: &Bytes) -> Result<String, Error> {
        let moved = Mutex::new(Instant::now());
        let mut first = pin!(self.put(url, data.clone(), &moved));
        loop {
            let idle = lock(&moved).elapsed();
            if idle >= HEDGE_AFTER {
                break;
            }
            tokio::select! {
                result = &mut first => return result,
                () = tokio::time::sleep(HEDGE_AFTER - idle) => {}
            }
        }
        tracing::warn!("Part upload is not moving; opening a second connection");
        let moved_again = Mutex::new(Instant::now());
        let mut second = pin!(self.put(url, data.clone(), &moved_again));
        tokio::select! {
            result = &mut first => match result {
                Ok(etag) => Ok(etag),
                Err(_) => second.await,
            },
            result = &mut second => match result {
                Ok(etag) => Ok(etag),
                Err(_) => first.await,
            },
        }
    }

    async fn put(&self, url: &str, data: Bytes, moved: &Mutex<Instant>) -> Result<String, Error> {
        let size = data.len();
        let (chunks, body) = flume::bounded::<Result<Bytes, io::Error>>(1);
        let feed = async {
            for start in (0..size).step_by(BODY_CHUNK) {
                let chunk = data.slice(start..(start + BODY_CHUNK).min(size));
                if chunks.send_async(Ok(chunk)).await.is_err() {
                    break;
                }
                *lock(moved) = Instant::now();
            }
            drop(chunks);
            std::future::pending::<()>().await;
        };
        let stalled = async {
            loop {
                let idle = lock(moved).elapsed();
                if idle >= STALLED_AFTER {
                    break;
                }
                tokio::time::sleep(STALLED_AFTER - idle).await;
            }
        };
        let request = self
            .client
            .http
            .put(url)
            .header(header::CONTENT_LENGTH, size)
            .body(reqwest::Body::wrap_stream(body.into_stream()))
            .send();
        let response = tokio::select! {
            response = request => response?,
            () = feed => return Err(Error::Offline("the part was not sent".into())),
            () = stalled => return Err(Error::Offline("the part upload stalled".into())),
        };
        let status = response.status();
        if status == StatusCode::NOT_FOUND {
            return Err(Error::Refused {
                status: 404,
                code: "upload_not_found".into(),
            });
        }
        if !status.is_success() {
            return Err(Error::Offline(format!("storage answered {status}")));
        }
        response
            .headers()
            .get(header::ETAG)
            .and_then(|etag| etag.to_str().ok())
            .map(str::to_string)
            .ok_or_else(|| Error::Offline("storage did not confirm the part".into()))
    }

    async fn complete(
        &self,
        progress: &mut UploadProgress,
        last: u32,
        info: &Finish,
    ) -> Result<(), Error> {
        progress.parts.retain(|number, _| *number <= last);
        let parts: Vec<Value> = progress
            .parts
            .iter()
            .map(|(number, part)| {
                json!({ "partNumber": number, "etag": part.etag, "size": part.size })
            })
            .collect();
        let answer: Result<Value, Error> = self
            .cap(
                "complete",
                json!({
                    "uploadId": progress.upload_id,
                    "parts": parts,
                    "durationInSecs": info.duration,
                    "width": info.width,
                    "height": info.height,
                }),
            )
            .await;
        match answer {
            Ok(_) => {}
            Err(error) if is_code(&error, "upload_already_completed") => {}
            Err(error) => return Err(error),
        }
        progress.completed = true;
        progress.save(self.options.progress).map_err(local)
    }
}

async fn next_segment(source: &Source) -> Option<Segment> {
    match source {
        Source::Segments { events, .. } => events.recv_async().await.ok(),
        Source::File(_) => std::future::pending().await,
    }
}
