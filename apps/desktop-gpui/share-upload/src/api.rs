use reqwest::{Method, StatusCode};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{sync::Arc, time::Duration};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
const POOL_IDLE_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    /// The session is missing, revoked or expired.
    SignedOut,
    /// Nothing answered, or it answered that it cannot right now.
    Offline(String),
    /// A definite answer that trying again will not change.
    Refused {
        status: u16,
        code: String,
    },
    /// The recording's own files cannot be read.
    Local(String),
    Cancelled,
}

impl std::fmt::Display for Error {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::SignedOut => formatter.write_str("Sign in again to upload this recording"),
            Self::Offline(detail) => write!(formatter, "No connection: {detail}"),
            Self::Refused { status, code } => write!(formatter, "Upload refused: {status} {code}"),
            Self::Local(detail) => write!(formatter, "Could not read the recording: {detail}"),
            Self::Cancelled => formatter.write_str("Upload cancelled"),
        }
    }
}

impl std::error::Error for Error {}

impl From<reqwest::Error> for Error {
    fn from(error: reqwest::Error) -> Self {
        Self::Offline(describe(error))
    }
}

/// Signed addresses are secrets, so no error may carry one.
fn describe(error: reqwest::Error) -> String {
    let error = error.without_url();
    let mut text = error.to_string();
    let mut source = std::error::Error::source(&error);
    while let Some(inner) = source {
        text.push_str(": ");
        text.push_str(&inner.to_string());
        source = inner.source();
    }
    text
}

pub(crate) fn retryable(status: StatusCode) -> bool {
    status.is_server_error()
        || matches!(
            status,
            StatusCode::REQUEST_TIMEOUT | StatusCode::TOO_MANY_REQUESTS
        )
}

pub(crate) async fn refusal(response: reqwest::Response) -> Error {
    let status = response.status();
    if retryable(status) {
        return Error::Offline(format!("the server answered {status}"));
    }
    let body = response.json::<Value>().await.unwrap_or_default();
    if body.get("fileRemoved").and_then(Value::as_bool) == Some(true) {
        return Error::Refused {
            status: status.as_u16(),
            code: "file_removed".into(),
        };
    }
    let code = ["code", "error"]
        .iter()
        .find_map(|key| body.get(key).and_then(Value::as_str))
        .unwrap_or("request_failed")
        .to_string();
    Error::Refused {
        status: status.as_u16(),
        code,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum VideoState {
    Waiting,
    Processing,
    Ready,
    Failed,
    Deleted,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Video {
    pub id: String,
    pub url: String,
    pub title: String,
    pub state: VideoState,
    #[serde(default)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatedVideo {
    pub id: String,
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Me {
    pub id: String,
    pub email: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Grant {
    pub cap_video_id: String,
    pub token: String,
    pub upload_url: String,
}

type Token = Arc<dyn Fn() -> Option<String> + Send + Sync>;

/// The app API described in `apps/share/docs/CONTRACT.md`.
#[derive(Clone)]
pub struct Client {
    pub(crate) http: reqwest::Client,
    server: String,
    token: Token,
}

impl Client {
    /// `token` is asked before every call, so signing out takes effect at once.
    pub fn new(
        server: &str,
        token: impl Fn() -> Option<String> + Send + Sync + 'static,
    ) -> Result<Self, Error> {
        Ok(Self {
            http: reqwest::Client::builder()
                .connect_timeout(CONNECT_TIMEOUT)
                .pool_idle_timeout(POOL_IDLE_TIMEOUT)
                .redirect(reqwest::redirect::Policy::none())
                .build()?,
            server: server.trim_end_matches('/').to_string(),
            token: Arc::new(token),
        })
    }

    async fn send(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<reqwest::Response, Error> {
        let token = (self.token)().ok_or(Error::SignedOut)?;
        let mut request = self
            .http
            .request(method, format!("{}/api/app{path}", self.server))
            .timeout(REQUEST_TIMEOUT)
            .bearer_auth(token);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let response = request.send().await?;
        match response.status() {
            StatusCode::UNAUTHORIZED => Err(Error::SignedOut),
            status if status.is_success() => Ok(response),
            _ => Err(refusal(response).await),
        }
    }

    async fn call<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<T, Error> {
        Ok(self.send(method, path, body).await?.json().await?)
    }

    pub async fn me(&self) -> Result<Me, Error> {
        self.call(Method::GET, "/me", None).await
    }

    /// The same `client_key` always answers with the same video.
    pub async fn create_video(
        &self,
        title: &str,
        client_key: &str,
        source: &str,
    ) -> Result<CreatedVideo, Error> {
        self.call(
            Method::POST,
            "/videos",
            Some(json!({ "title": title, "clientKey": client_key, "source": source })),
        )
        .await
    }

    pub async fn video(&self, id: &str) -> Result<Video, Error> {
        self.call(Method::GET, &format!("/videos/{id}"), None).await
    }

    pub async fn rename_video(&self, id: &str, title: &str) -> Result<Video, Error> {
        self.call(
            Method::PATCH,
            &format!("/videos/{id}"),
            Some(json!({ "title": title })),
        )
        .await
    }

    pub async fn delete_video(&self, id: &str) -> Result<(), Error> {
        match self
            .send(Method::DELETE, &format!("/videos/{id}"), None)
            .await
        {
            Ok(_) | Err(Error::Refused { status: 404, .. }) => Ok(()),
            Err(error) => Err(error),
        }
    }

    pub(crate) async fn grant(&self, id: &str, restart: bool) -> Result<Grant, Error> {
        let body = if restart {
            json!({ "restart": true })
        } else {
            json!({})
        };
        self.call(Method::POST, &format!("/videos/{id}/upload"), Some(body))
            .await
    }

    pub(crate) async fn uploaded(
        &self,
        id: &str,
        finish: &crate::upload::Finish,
    ) -> Result<Video, Error> {
        self.call(
            Method::POST,
            &format!("/videos/{id}/uploaded"),
            Some(json!({
                "durationSeconds": finish.duration,
                "width": finish.width,
                "height": finish.height,
            })),
        )
        .await
    }
}
