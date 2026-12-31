use std::{io::Write, path::PathBuf, process::ExitCode, time::Duration};

use clap::{Args, Parser, Subcommand};
use permanent_share_core::{
    api,
    config::{self, confirm, video_id},
    upload,
};
use serde::Serialize;
use serde_json::{Value, json};

const HELP: &str = "\
FOR AGENTS
  Add --json to any command: one JSON object on stdout, progress on stderr, and a non-zero exit
  code with {\"error\": \"...\"} when it fails. Ask the person before you upload, then
  pass --yes. Anyone who has the link can watch.

KEY
  Create a key in the library under Settings, then run `permanent-share key set`, or set
  PERMANENT_SHARE_KEY. A key is never accepted as an argument.

EXAMPLES
  permanent-share upload demo.mp4 --title \"New menu\" --json
  permanent-share delete https://share.example.com/<id>";

#[derive(Parser)]
#[command(
    name = "permanent-share",
    version,
    about = "Upload a video and get a Permanent Share link",
    after_help = HELP
)]
struct Cli {
    /// Print one JSON object on stdout
    #[arg(long, global = true)]
    json: bool,
    /// Show retries and other details
    #[arg(long, short, global = true)]
    verbose: bool,
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Upload a video file and print its link
    Upload(UploadArgs),
    /// Delete one of your videos, so its link stops working
    Delete(DeleteArgs),
    /// Save, check or remove the access key
    Key(KeyArgs),
    /// Check the key and the connection
    Doctor,
}

#[derive(Args)]
struct ShareArgs {
    /// Title shown on the page
    #[arg(long)]
    title: Option<String>,
    /// Skip the confirmation. Only after the person has agreed
    #[arg(long, short)]
    yes: bool,
    /// Longest time in seconds to wait until the video plays. 0 returns right after the upload
    #[arg(long, default_value_t = 600)]
    wait: u64,
}

#[derive(Args)]
struct UploadArgs {
    /// MP4, or MOV, MKV, WebM or AVI, which are converted first
    file: PathBuf,
    #[command(flatten)]
    share: ShareArgs,
}

#[derive(Args)]
struct DeleteArgs {
    /// The link or its ID
    video: String,
    /// Skip the confirmation
    #[arg(long, short)]
    yes: bool,
}

#[derive(Args)]
struct KeyArgs {
    #[command(subcommand)]
    command: KeyCommands,
}

#[derive(Subcommand)]
enum KeyCommands {
    /// Read a key from the terminal or from stdin, check it and save it for this user only
    Set,
    /// Show whose key is in use, never the key itself
    Status,
    /// Remove the saved key from this computer
    Remove,
}

fn write_json<T: Serialize>(value: &T) -> Result<(), String> {
    let mut stdout = std::io::stdout().lock();
    serde_json::to_writer(&mut stdout, value).map_err(|error| error.to_string())?;
    writeln!(stdout)
        .and_then(|()| stdout.flush())
        .map_err(|error| error.to_string())
}

struct Answer {
    json: Value,
    text: String,
}

async fn share_file(file: PathBuf, share: ShareArgs) -> Result<Answer, String> {
    let client = api::Client::from_settings()?;
    let shared = upload::share(
        &client,
        upload::Request {
            file,
            title: share.title,
            yes: share.yes,
            wait: Duration::from_secs(share.wait),
        },
    )
    .await?;
    let video = shared.video;
    if video.state != "ready" {
        eprintln!("The video is still being processed. The page starts it by itself");
    }
    Ok(Answer {
        json: json!({
            "id": video.id,
            "url": video.url,
            "title": video.title,
            "state": video.state,
            "durationSeconds": shared.info.seconds,
        }),
        text: video.url,
    })
}

async fn delete(args: DeleteArgs) -> Result<Answer, String> {
    let client = api::Client::from_settings()?;
    let video = client.video(&video_id(&args.video)?).await?;
    confirm(
        args.yes,
        &format!(
            "Delete \"{}\"? Its link stops working for everyone, and this cannot be undone",
            video.title
        ),
    )?;
    client.delete(&video.id).await?;
    Ok(Answer {
        json: json!({ "id": video.id, "deleted": true }),
        text: format!("Deleted {}", video.url),
    })
}

async fn key(args: KeyArgs) -> Result<Answer, String> {
    match args.command {
        KeyCommands::Set => {
            let key = config::read_new_key()?;
            let me = api::Client::new(config::server()?, key.clone())?
                .me()
                .await?;
            config::write_private(&config::key_file()?, key.as_bytes())?;
            Ok(Answer {
                json: json!({ "saved": true, "name": me.name, "email": me.email }),
                text: format!("Saved. Videos will belong to {} ({})", me.name, me.email),
            })
        }
        KeyCommands::Status => {
            let key = config::key()?;
            let me = api::Client::new(config::server()?, key.value)?.me().await?;
            Ok(Answer {
                json: json!({ "source": key.source, "name": me.name, "email": me.email }),
                text: format!(
                    "Signed in as {} ({}), key from the {}",
                    me.name, me.email, key.source
                ),
            })
        }
        KeyCommands::Remove => {
            let removed = match std::fs::remove_file(config::key_file()?) {
                Ok(()) => true,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
                Err(error) => return Err(error.to_string()),
            };
            Ok(Answer {
                json: json!({ "removed": removed }),
                text: "The key is no longer on this computer. Revoke it in the library too"
                    .to_string(),
            })
        }
    }
}

async fn doctor() -> Result<Answer, String> {
    let server = config::server()?;
    let account = match config::key() {
        Ok(key) => api::Client::new(server.clone(), key.value)?
            .me()
            .await
            .map(|me| me.email)
            .map_err(String::from),
        Err(error) => Err(error),
    };
    let ready = account.is_ok();
    let text = format!(
        "Server: {server}\nKey: {}",
        match &account {
            Ok(email) => format!("works, {email}"),
            Err(error) => error.clone(),
        }
    );
    Ok(Answer {
        json: json!({
            "server": server,
            "canUpload": ready,
            "account": account.as_ref().ok(),
            "keyProblem": account.as_ref().err(),
        }),
        text,
    })
}

async fn run(cli: Cli) -> Result<Answer, String> {
    match cli.command {
        Commands::Upload(args) => share_file(args.file, args.share).await,
        Commands::Delete(args) => delete(args).await,
        Commands::Key(args) => key(args).await,
        Commands::Doctor => doctor().await,
    }
}

fn main() -> ExitCode {
    let wants_json = std::env::args().any(|argument| argument == "--json");
    let cli = match Cli::try_parse() {
        Ok(cli) => cli,
        Err(error) => {
            if wants_json && error.use_stderr() {
                let _ = write_json(&json!({ "error": error.to_string() }));
            }
            error.exit();
        }
    };
    let result = start(cli);
    match result {
        Ok(answer) => {
            let written = if wants_json {
                write_json(&answer.json)
            } else {
                writeln!(std::io::stdout(), "{}", answer.text).map_err(|error| error.to_string())
            };
            if written.is_err() {
                return ExitCode::FAILURE;
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            if wants_json {
                let _ = write_json(&json!({ "error": error }));
            }
            eprintln!("Error: {error}");
            ExitCode::FAILURE
        }
    }
}

fn start(cli: Cli) -> Result<Answer, String> {
    config::private_dir(&config::home()?)?;
    ffmpeg::init().map_err(|error| error.to_string())?;
    ffmpeg::log::set_level(ffmpeg::log::Level::Fatal);
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_max_level(if cli.verbose {
            tracing::Level::INFO
        } else {
            tracing::Level::ERROR
        })
        .init();
    tokio::runtime::Runtime::new()
        .map_err(|error| error.to_string())?
        .block_on(run(cli))
}
