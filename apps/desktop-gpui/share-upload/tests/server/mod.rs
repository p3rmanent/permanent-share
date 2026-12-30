//! A local HTTP server with the rules of our API, Cap Infra's multipart API
//! and S3: bearer tokens, a minimum part size, matching ETags, no gaps.

use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    path::Path,
    sync::{Arc, Mutex, MutexGuard},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::Notify,
};

pub const TOKEN: &str = "app-token";
pub const VIDEO: &str = "0123456789abcde";
const MIN_PART: usize = 5 * 1024 * 1024;

#[derive(Default)]
struct State {
    online: bool,
    refused: usize,
    break_puts: usize,
    token_uses_left: Option<usize>,
    grants: usize,
    upload: usize,
    open: bool,
    parts: BTreeMap<u32, Vec<u8>>,
    puts: Vec<u32>,
    stored: Option<Vec<u8>>,
    finish: Option<(f64, u64, u64)>,
    lose_report: bool,
    state: &'static str,
}

pub struct Server {
    port: u16,
    state: Arc<Mutex<State>>,
    changed: Arc<Notify>,
}

struct Request {
    method: String,
    path: String,
    bearer: String,
    body: Vec<u8>,
}

fn etag(data: &[u8]) -> String {
    let sum = data.iter().fold(0xcbf2_9ce4_8422_2325_u64, |sum, byte| {
        (sum ^ u64::from(*byte)).wrapping_mul(0x100_0000_01b3)
    });
    format!("\"{sum:016x}\"")
}

impl Server {
    pub async fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let state = Arc::new(Mutex::new(State {
            online: true,
            state: "waiting",
            ..State::default()
        }));
        let changed = Arc::new(Notify::new());
        let server = Self {
            port,
            state: state.clone(),
            changed: changed.clone(),
        };
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                let state = state.clone();
                let changed = changed.clone();
                tokio::spawn(async move {
                    serve(stream, port, &state).await;
                    changed.notify_waiters();
                });
            }
        });
        server
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap()
    }

    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    async fn wait(&self, done: impl Fn(&State) -> bool) {
        loop {
            let changed = self.changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            if done(&self.state()) {
                return;
            }
            changed.await;
        }
    }

    pub async fn wait_for_puts(&self, count: usize) {
        self.wait(|state| state.puts.len() >= count).await;
    }

    pub async fn wait_for_refused(&self, count: usize) {
        self.wait(|state| state.refused >= count).await;
    }

    /// Resolves once the client has written down `count` parts from the start.
    pub async fn wait_for_saved(&self, progress: &Path, count: u32) {
        self.wait_for_puts(count as usize).await;
        loop {
            let saved = std::fs::read(progress)
                .ok()
                .and_then(|data| serde_json::from_slice::<Value>(&data).ok())
                .unwrap_or_default();
            if (1..=count).all(|part| saved["parts"].get(part.to_string()).is_some()) {
                return;
            }
            tokio::task::yield_now().await;
        }
    }

    pub fn set_online(&self, online: bool) {
        self.state().online = online;
    }

    pub fn break_next_puts(&self, count: usize) {
        self.state().break_puts = count;
    }

    pub fn expire_tokens_after(&self, uses: usize) {
        self.state().token_uses_left = Some(uses);
    }

    pub fn forget_upload(&self) {
        let mut state = self.state();
        state.open = false;
        state.parts.clear();
    }

    pub fn lose_uploaded_report(&self) {
        self.state().lose_report = true;
    }

    pub fn accept_uploaded_report(&self) {
        self.state().lose_report = false;
    }

    pub fn grants(&self) -> usize {
        self.state().grants
    }

    pub fn puts(&self) -> Vec<u32> {
        self.state().puts.clone()
    }

    pub fn stored(&self) -> Option<Vec<u8>> {
        self.state().stored.clone()
    }

    pub fn finish(&self) -> Option<(f64, u64, u64)> {
        self.state().finish
    }
}

async fn read_request(stream: &mut TcpStream, state: &Mutex<State>) -> Option<Request> {
    let mut data = Vec::new();
    let head = loop {
        if let Some(end) = data.windows(4).position(|bytes| bytes == b"\r\n\r\n") {
            break end;
        }
        if stream.read_buf(&mut data).await.ok()? == 0 {
            return None;
        }
    };
    let text = String::from_utf8(data[..head].to_vec()).ok()?;
    let mut lines = text.lines();
    let mut first = lines.next()?.split(' ');
    let (method, path) = (first.next()?.to_string(), first.next()?.to_string());
    let header = |name: &str| {
        text.lines()
            .filter_map(|line| line.split_once(": "))
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.to_string())
    };
    assert!(
        header("transfer-encoding").is_none(),
        "S3 refuses chunked parts"
    );
    let length = header("content-length").map_or(0, |value| value.parse().unwrap());
    let mut body = data.split_off(head + 4);
    if method == "PUT" {
        let broken = {
            let mut state = state.lock().unwrap();
            let broken = state.break_puts > 0;
            state.break_puts = state.break_puts.saturating_sub(1);
            broken
        };
        if broken {
            return None;
        }
    }
    while body.len() < length {
        if stream.read_buf(&mut body).await.ok()? == 0 {
            return None;
        }
    }
    Some(Request {
        method,
        path,
        bearer: header("authorization")
            .and_then(|value| value.strip_prefix("Bearer ").map(str::to_string))
            .unwrap_or_default(),
        body,
    })
}

async fn serve(mut stream: TcpStream, port: u16, state: &Mutex<State>) {
    {
        let mut state = state.lock().unwrap();
        if !state.online {
            state.refused += 1;
            return;
        }
    }
    let Some(request) = read_request(&mut stream, state).await else {
        return;
    };
    let answer = {
        let mut state = state.lock().unwrap();
        if !state.online {
            state.refused += 1;
            return;
        }
        answer(&request, port, &mut state)
    };
    let Some((status, etag, body)) = answer else {
        return;
    };
    let etag = etag.map_or_else(String::new, |etag| format!("ETag: {etag}\r\n"));
    let body = body.to_string();
    let response = format!(
        "HTTP/1.1 {status} X\r\nContent-Length: {}\r\n{etag}Connection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
}

type Answer = Option<(u16, Option<String>, Value)>;

fn answer(request: &Request, port: u16, state: &mut State) -> Answer {
    let body: Value = if request.method == "PUT" {
        Value::Null
    } else {
        serde_json::from_slice(&request.body).unwrap_or_default()
    };
    let say = |status, body| Some((status, None, body));
    let video = |state: &State| {
        json!({ "id": VIDEO, "url": format!("https://share.example/{VIDEO}"),
            "title": "Test", "state": state.state, "error": null })
    };

    if let Some(part) = request.path.strip_prefix("/storage/") {
        let (upload, number) = part.split_once('/').unwrap();
        if !state.open || upload != format!("upload-{}", state.upload) {
            return say(404, json!({}));
        }
        let number = number.parse().unwrap();
        state.puts.push(number);
        let tag = etag(&request.body);
        state.parts.insert(number, request.body.clone());
        return Some((200, Some(tag), Value::Null));
    }

    if let Some(step) = request.path.strip_prefix("/cap/") {
        if request.bearer != format!("cap-token-{}", state.grants) {
            return say(401, json!({ "code": "upload_token_expired" }));
        }
        if let Some(left) = &mut state.token_uses_left {
            if *left == 0 {
                state.token_uses_left = None;
                return say(401, json!({ "code": "upload_token_expired" }));
            }
            *left -= 1;
        }
        let known = body["uploadId"] == format!("upload-{}", state.upload) && state.open;
        return match step {
            "initiate" => {
                if !state.open {
                    state.open = true;
                    state.upload += 1;
                    state.parts.clear();
                }
                say(
                    200,
                    json!({ "uploadId": format!("upload-{}", state.upload) }),
                )
            }
            "presign-part" => {
                let parts: Vec<Value> = body["partNumbers"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|number| {
                        json!({ "partNumber": number, "presignedUrl":
                            format!("http://127.0.0.1:{port}/storage/{}/{number}",
                                body["uploadId"].as_str().unwrap()) })
                    })
                    .collect();
                assert!(!parts.is_empty() && parts.len() <= 50);
                say(200, json!({ "parts": parts }))
            }
            "complete" if !known => say(404, json!({ "code": "upload_not_found" })),
            "complete" => {
                let mut whole = Vec::new();
                let parts = body["parts"].as_array().unwrap();
                for (index, part) in parts.iter().enumerate() {
                    let number = part["partNumber"].as_u64().unwrap() as u32;
                    assert_eq!(number as usize, index + 1);
                    let data = &state.parts[&number];
                    if part["etag"] != etag(data) || part["size"] != data.len() {
                        return say(400, json!({ "code": "parts_mismatch" }));
                    }
                    assert!(index + 1 == parts.len() || data.len() >= MIN_PART);
                    whole.extend_from_slice(data);
                }
                state.stored = Some(whole);
                state.open = false;
                say(200, json!({ "success": true }))
            }
            step => panic!("unexpected step {step}"),
        };
    }

    if request.bearer != TOKEN {
        return say(401, json!({ "error": "signed_out" }));
    }
    let path = request.path.strip_prefix("/api/app/videos/").unwrap();
    match (request.method.as_str(), path.split_once('/')) {
        ("GET", None) => say(200, video(state)),
        ("POST", Some((VIDEO, "upload"))) => {
            state.grants += 1;
            say(
                200,
                json!({ "capVideoId": "cap-video", "token": format!("cap-token-{}", state.grants),
                    "uploadUrl": format!("http://127.0.0.1:{port}/cap"),
                    "expiresAt": "2030-01-01T00:00:00Z" }),
            )
        }
        ("POST", Some((VIDEO, "uploaded"))) => {
            if state.lose_report {
                return None;
            }
            assert!(state.stored.is_some(), "reported before it was complete");
            state.finish = Some((
                body["durationSeconds"].as_f64().unwrap(),
                body["width"].as_u64().unwrap(),
                body["height"].as_u64().unwrap(),
            ));
            state.state = "processing";
            say(200, video(state))
        }
        (method, _) => panic!("unexpected call {method} {}", request.path),
    }
}
