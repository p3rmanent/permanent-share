use std::time::Duration;

use reqwest::{Method, StatusCode, header::RETRY_AFTER, redirect::Policy};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::config;

const CALL_TIMEOUT: Duration = Duration::from_secs(8);
const SLOW_CALL_TIMEOUT: Duration = Duration::from_secs(25);
const MOST_TRIES: u32 = 6;

#[derive(Debug)]
pub struct Failure {
    pub status: Option<StatusCode>,
    pub code: String,
}

impl Failure {
    pub fn is(&self, status: u16) -> bool {
        self.status.is_some_and(|value| value.as_u16() == status)
    }

    fn worth_retrying(&self) -> bool {
        match self.status {
            None => true,
            Some(status) => {
                status.is_server_error()
                    || matches!(status.as_u16(), 408 | 429)
                    || self.code == "completion_in_progress"
            }
        }
    }
}

impl From<Failure> for String {
    fn from(failure: Failure) -> Self {
        match failure.status {
            Some(StatusCode::UNAUTHORIZED) => {
                "The access key was refused. It may have been revoked. Create a new one in the library settings and run `permanent-share key set`".to_string()
            }
            Some(StatusCode::NOT_FOUND) => "That video was not found".to_string(),
            Some(status) => format!("The server answered {status} ({})", failure.code),
            None => format!("No connection: {}", failure.code),
        }
    }
}

pub fn pause_before(attempt: u32) -> Duration {
    Duration::from_millis(400 * 2u64.pow(attempt.min(5)))
}

pub struct Call<'a> {
    pub method: Method,
    pub url: String,
    pub token: &'a str,
    pub body: Option<Value>,
    pub timeout: Duration,
}

pub async fn call<T: DeserializeOwned>(
    http: &reqwest::Client,
    call: Call<'_>,
) -> Result<T, Failure> {
    let mut attempt = 0;
    loop {
        let (failure, wait) = match send(http, &call).await {
            Ok(value) => {
                return serde_json::from_value(value).map_err(|_| Failure {
                    status: None,
                    code: "unexpected_answer".to_string(),
                });
            }
            Err(failure) => failure,
        };
        attempt += 1;
        if attempt >= MOST_TRIES || !failure.worth_retrying() {
            return Err(failure);
        }
        tracing::warn!(attempt, code = %failure.code, "Trying again");
        tokio::time::sleep(wait.unwrap_or_else(|| pause_before(attempt))).await;
    }
}

async fn send(
    http: &reqwest::Client,
    call: &Call<'_>,
) -> Result<Value, (Failure, Option<Duration>)> {
    let lost = |error: reqwest::Error| {
        let code = if error.is_timeout() {
            "timed_out"
        } else {
            "connection_failed"
        };
        (
            Failure {
                status: None,
                code: code.to_string(),
            },
            None,
        )
    };
    let mut request = http
        .request(call.method.clone(), &call.url)
        .bearer_auth(call.token)
        .timeout(call.timeout);
    if let Some(body) = &call.body {
        request = request.json(body);
    }
    let response = request.send().await.map_err(lost)?;
    let status = response.status();
    let wait = response
        .headers()
        .get(RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok())
        .map(|seconds: u64| Duration::from_secs(seconds.min(30)));
    let body = response.bytes().await.map_err(lost)?;
    let value: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(value);
    }
    let code = ["code", "error"]
        .iter()
        .find_map(|name| value.get(name)?.as_str())
        .unwrap_or("no_details")
        .chars()
        .take(80)
        .collect();
    Err((
        Failure {
            status: Some(status),
            code,
        },
        wait,
    ))
}

#[derive(Deserialize)]
pub struct Me {
    pub email: String,
    pub name: String,
}

#[derive(Deserialize)]
pub struct CreatedVideo {
    pub id: String,
}

#[derive(Deserialize)]
pub struct Video {
    pub id: String,
    pub url: String,
    pub title: String,
    pub state: String,
    pub error: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadAccess {
    pub cap_video_id: String,
    pub token: String,
    pub upload_url: String,
}

pub struct Client {
    pub http: reqwest::Client,
    server: String,
    key: String,
}

impl Client {
    pub fn new(server: String, key: String) -> Result<Self, String> {
        let http = reqwest::Client::builder()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(6))
            .user_agent(concat!("permanent-share/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|error| error.to_string())?;
        Ok(Self { http, server, key })
    }

    pub fn from_settings() -> Result<Self, String> {
        Self::new(config::server()?, config::key()?.value)
    }

    async fn ask<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
        timeout: Duration,
    ) -> Result<T, Failure> {
        call(
            &self.http,
            Call {
                method,
                url: format!("{}/api/app{path}", self.server),
                token: &self.key,
                body,
                timeout,
            },
        )
        .await
    }

    pub async fn me(&self) -> Result<Me, Failure> {
        self.ask(Method::GET, "/me", None, CALL_TIMEOUT).await
    }

    pub async fn create(&self, title: &str, client_key: &str) -> Result<CreatedVideo, Failure> {
        let body = json!({ "title": title, "clientKey": client_key, "source": "cli" });
        self.ask(Method::POST, "/videos", Some(body), CALL_TIMEOUT)
            .await
    }

    pub async fn video(&self, id: &str) -> Result<Video, Failure> {
        self.ask(Method::GET, &format!("/videos/{id}"), None, CALL_TIMEOUT)
            .await
    }

    pub async fn rename(&self, id: &str, title: &str) -> Result<Video, Failure> {
        self.ask(
            Method::PATCH,
            &format!("/videos/{id}"),
            Some(json!({ "title": title })),
            CALL_TIMEOUT,
        )
        .await
    }

    pub async fn delete(&self, id: &str) -> Result<(), Failure> {
        self.ask::<Value>(
            Method::DELETE,
            &format!("/videos/{id}"),
            None,
            SLOW_CALL_TIMEOUT,
        )
        .await
        .map(|_| ())
    }

    pub async fn open_upload(&self, id: &str) -> Result<UploadAccess, Failure> {
        self.ask(
            Method::POST,
            &format!("/videos/{id}/upload"),
            Some(json!({})),
            SLOW_CALL_TIMEOUT,
        )
        .await
    }

    pub async fn uploaded(&self, id: &str, info: Value) -> Result<Video, Failure> {
        self.ask(
            Method::POST,
            &format!("/videos/{id}/uploaded"),
            Some(info),
            CALL_TIMEOUT,
        )
        .await
    }

    pub async fn cap<T: DeserializeOwned>(
        &self,
        access: &UploadAccess,
        step: &str,
        body: Value,
    ) -> Result<T, Failure> {
        call(
            &self.http,
            Call {
                method: Method::POST,
                url: format!("{}/{step}", access.upload_url.trim_end_matches('/')),
                token: &access.token,
                body: Some(body),
                timeout: if step == "complete" {
                    SLOW_CALL_TIMEOUT
                } else {
                    CALL_TIMEOUT
                },
            },
        )
        .await
    }
}
