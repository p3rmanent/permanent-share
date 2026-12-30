mod api;
mod automation;
mod capture;
mod config;
mod media;
mod project;
mod upload;

// These come unchanged from Cap's command line tool, so merging Cap's updates stays easy.
// Only Instant recording is used here, which leaves some of their functions unused.
#[allow(dead_code)]
#[path = "../../cli/src/file_identity.rs"]
mod file_identity;
#[allow(dead_code)]
#[path = "../../cli/src/instant_integrity.rs"]
mod instant_integrity;
#[allow(dead_code)]
#[path = "../../cli/src/record.rs"]
mod record;
#[allow(dead_code)]
#[path = "../../cli/src/session.rs"]
mod session;
#[allow(dead_code)]
#[path = "../../cli/src/targets.rs"]
mod targets;

use std::{
    io::{IsTerminal, Write},
    path::PathBuf,
    process::ExitCode,
    time::Duration,
};

use clap::{Args, Parser, Subcommand, ValueEnum};
use serde::Serialize;
use serde_json::{Value, json};

const STACK_SIZE: usize = 16 * 1024 * 1024;

const HELP: &str = "\
FOR AGENTS
  Add --json to any command: one JSON object on stdout, progress on stderr, and a non-zero exit
  code with {\"error\": \"...\"} when it fails. Ask the person before you record and before you
  upload, then pass --yes. Anyone who has the link can watch.

KEY
  Create a key in the library under Settings, then run `permanent-share key set`, or set
  PERMANENT_SHARE_KEY. A key is never accepted as an argument.

EXAMPLES
  permanent-share upload demo.mp4 --title \"New menu\" --json
  permanent-share targets --json
  permanent-share record --window <id> --duration 30 --json
  permanent-share record --screen main --detach --json
  permanent-share stop --title \"New menu\" --json";

#[derive(Parser)]
#[command(
    name = "permanent-share",
    version,
    about = "Record or upload a video and get a Permanent Share link",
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
    /// Record a window or screen, upload it and print its link
    Record(capture::RecordArgs),
    /// Stop a recording started with `record --detach`, upload it and print its link
    Stop(capture::StopArgs),
    /// List the screens, windows and microphones that can be recorded
    Targets,
    /// Delete one of your videos, so its link stops working
    Delete(DeleteArgs),
    /// Save, check or remove the access key
    Key(KeyArgs),
    /// Check the key, the connection and the recording permission
    Doctor,
}

#[derive(Args)]
pub struct ShareArgs {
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

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum OutputFormat {
    Text,
    Json,
}

fn resolve_format(json: bool, format: OutputFormat) -> OutputFormat {
    if json { OutputFormat::Json } else { format }
}

fn write_json<T: Serialize>(value: &T) -> Result<(), String> {
    let mut stdout = std::io::stdout().lock();
    serde_json::to_writer(&mut stdout, value).map_err(|error| error.to_string())?;
    writeln!(stdout)
        .and_then(|()| stdout.flush())
        .map_err(|error| error.to_string())
}

fn write_json_line<T: Serialize>(event: &T) -> Result<(), String> {
    capture::note_event(serde_json::to_value(event).map_err(|error| error.to_string())?);
    Ok(())
}

pub fn confirm(yes: bool, question: &str) -> Result<(), String> {
    if yes {
        return Ok(());
    }
    if !std::io::stdin().is_terminal() {
        return Err(format!(
            "Not confirmed: {question}. Ask the person first, then run it again with --yes"
        ));
    }
    eprint!("{question} [y/N] ");
    let mut answer = String::new();
    std::io::stdin()
        .read_line(&mut answer)
        .map_err(|error| error.to_string())?;
    if matches!(answer.trim().to_ascii_lowercase().as_str(), "y" | "yes") {
        Ok(())
    } else {
        Err("Cancelled".to_string())
    }
}

pub struct Answer {
    pub json: Value,
    pub text: String,
}

pub async fn share_file(file: PathBuf, share: ShareArgs) -> Result<Answer, String> {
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
    let text = if video.state == "ready" {
        video.url.clone()
    } else {
        eprintln!("The video is still being processed. The page starts it by itself");
        video.url.clone()
    };
    Ok(Answer {
        json: json!({
            "id": video.id,
            "url": video.url,
            "title": video.title,
            "state": video.state,
            "durationSeconds": shared.info.seconds,
        }),
        text,
    })
}

fn video_id(value: &str) -> Result<String, String> {
    let server = config::server()?;
    let id = value
        .strip_prefix(&format!("{server}/"))
        .unwrap_or(value)
        .trim_end_matches('/');
    if id.len() == 15
        && id
            .bytes()
            .all(|byte| b"0123456789abcdefghjkmnpqrstvwxyz".contains(&byte))
    {
        Ok(id.to_string())
    } else {
        Err(format!("{value} is not a Permanent Share link"))
    }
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
    let can_record = capture::may_record();
    let ready = account.is_ok();
    let text = format!(
        "Server: {server}\nKey: {}\nScreen recording: {}",
        match &account {
            Ok(email) => format!("works, {email}"),
            Err(error) => error.clone(),
        },
        if can_record {
            "allowed".to_string()
        } else {
            capture::PERMISSION_HELP.to_string()
        }
    );
    Ok(Answer {
        json: json!({
            "server": server,
            "canUpload": ready,
            "canRecord": can_record,
            "account": account.as_ref().ok(),
            "keyProblem": account.as_ref().err(),
            "recordProblem": (!can_record).then_some(capture::PERMISSION_HELP),
        }),
        text,
    })
}

fn list_targets(json: bool) -> Result<Answer, String> {
    let screens = targets::screens();
    let windows = targets::windows();
    let mics = targets::mics();
    let text = if json {
        String::new()
    } else {
        let mut lines = Vec::new();
        for screen in &screens {
            lines.push(format!(
                "screen  {:<12} {}{}",
                screen.id.to_string(),
                screen.name,
                if screen.primary { " (main)" } else { "" }
            ));
        }
        for window in &windows {
            lines.push(format!(
                "window  {:<12} {}: {}",
                window.id.to_string(),
                window.owner_name,
                window.name
            ));
        }
        for mic in &mics {
            lines.push(format!("mic     {}", mic.name));
        }
        lines.join("\n")
    };
    Ok(Answer {
        json: json!({ "screens": screens, "windows": windows, "mics": mics }),
        text,
    })
}

async fn run(cli: Cli) -> Result<Option<Answer>, String> {
    match cli.command {
        Commands::Upload(args) => share_file(args.file, args.share).await.map(Some),
        Commands::Record(args) => capture::record(args).await,
        Commands::Stop(args) => capture::stop(args).await.map(Some),
        Commands::Targets => list_targets(cli.json).map(Some),
        Commands::Delete(args) => delete(args).await.map(Some),
        Commands::Key(args) => key(args).await.map(Some),
        Commands::Doctor => doctor().await.map(Some),
    }
}

fn in_our_words(error: &str) -> String {
    error
        .replace(
            "cap record start --detach",
            "permanent-share record --detach",
        )
        .replace("cap record stop", "permanent-share stop")
        .replace("`cap targets screens`", "`permanent-share targets`")
        .replace("`cap targets windows`", "`permanent-share targets`")
        .replace("`cap targets mics`", "`permanent-share targets`")
        .replace("`cap targets`", "`permanent-share targets`")
}

fn main() -> ExitCode {
    cap_enc_ffmpeg::isolated_self_test::run_child_or_register_host();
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
            if let Some(answer) = answer {
                let written = if wants_json {
                    write_json(&answer.json)
                } else {
                    writeln!(std::io::stdout(), "{}", answer.text)
                        .map_err(|error| error.to_string())
                };
                if written.is_err() {
                    return ExitCode::FAILURE;
                }
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            let error = in_our_words(&error);
            if wants_json {
                let _ = write_json(&json!({ "error": error }));
            }
            eprintln!("Error: {error}");
            ExitCode::FAILURE
        }
    }
}

fn start(cli: Cli) -> Result<Option<Answer>, String> {
    let home = config::home()?;
    // The recording code keeps its session files here instead of in Cap's own folder.
    // No other thread exists yet, so changing the environment is safe.
    unsafe {
        std::env::set_var("CAP_GPUI_APP_DATA_DIR", &home);
    }
    config::private_dir(&home)?;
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
    std::thread::Builder::new()
        .name("permanent-share".to_string())
        .stack_size(STACK_SIZE)
        .spawn(move || {
            tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .thread_stack_size(STACK_SIZE)
                .build()
                .map_err(|error| error.to_string())?
                .block_on(run(cli))
        })
        .map_err(|error| error.to_string())?
        .join()
        .unwrap_or_else(|_| Err("The tool stopped unexpectedly".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_key_is_never_an_argument() {
        use clap::CommandFactory;
        Cli::command().debug_assert();
        for arguments in [
            vec!["permanent-share", "key", "set", "secret"],
            vec!["permanent-share", "upload", "a.mp4", "--key", "secret"],
        ] {
            assert!(Cli::try_parse_from(arguments).is_err());
        }
    }

    #[test]
    fn only_our_own_links_name_a_video() {
        assert_eq!(video_id("0123456789abcde").unwrap(), "0123456789abcde");
        assert_eq!(
            video_id("https://share.prmnt.is/0123456789abcde").unwrap(),
            "0123456789abcde"
        );
        assert!(video_id("https://example.com/0123456789abcde").is_err());
        assert!(video_id("../me").is_err());
    }
}
