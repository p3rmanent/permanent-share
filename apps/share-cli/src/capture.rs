use std::{
    ffi::OsString,
    io::IsTerminal,
    path::{Path, PathBuf},
    sync::Mutex,
};

use clap::{Args, FromArgMatches, Subcommand};
use serde_json::{Value, json};

use permanent_share_core::config::{self, confirm};

use crate::{Answer, ShareArgs, project, record, share_file, targets};

pub const PERMISSION_HELP: &str = "not allowed for the program that runs this command. Only a person can allow it: System Settings > Privacy & Security > Screen & System Audio Recording, switch on the program this command runs in, such as Terminal or Claude, then restart that program";

static EVENTS: Mutex<Vec<Value>> = Mutex::new(Vec::new());

pub fn note_event(event: Value) {
    if event["type"] == "started" {
        eprintln!("Recording");
    }
    if let Ok(mut events) = EVENTS.lock() {
        events.push(event);
    }
}

fn last_event(kind: &str) -> Option<Value> {
    EVENTS
        .lock()
        .ok()?
        .iter()
        .rev()
        .find(|event| event["type"] == kind)
        .cloned()
}

#[derive(Args)]
#[command(args_conflicts_with_subcommands = true)]
pub struct RecordArgs {
    #[command(subcommand)]
    worker: Option<Worker>,
    #[command(flatten)]
    start: StartArgs,
}

#[derive(Subcommand)]
enum Worker {
    #[command(name = "__session-run", hide = true)]
    SessionRun(Box<record::SessionRunArgs>),
}

#[derive(Args)]
struct StartArgs {
    /// A screen ID from `permanent-share targets`, or "main"
    #[arg(long, conflicts_with = "window")]
    screen: Option<String>,
    /// A window ID from `permanent-share targets`. Records only that window, even when covered
    #[arg(long)]
    window: Option<String>,
    /// Record this microphone, by its name in `permanent-share targets`
    #[arg(long)]
    mic: Option<String>,
    /// Record the sound this computer plays
    #[arg(long)]
    system_audio: bool,
    /// Stop by itself after this many seconds
    #[arg(long)]
    duration: Option<f64>,
    /// Record in the background until `permanent-share stop`
    #[arg(long, conflicts_with = "title")]
    detach: bool,
    /// Keep the recording on this computer and do not upload it
    #[arg(long, conflicts_with = "detach")]
    no_upload: bool,
    #[command(flatten)]
    share: ShareArgs,
}

#[derive(Args)]
pub struct StopArgs {
    /// The recordingId from `record --detach`. Not needed when only one is running
    #[arg(long)]
    id: Option<String>,
    /// Keep the recording on this computer and do not upload it
    #[arg(long)]
    no_upload: bool,
    #[command(flatten)]
    share: ShareArgs,
}

fn parse<T: Args + FromArgMatches>(arguments: Vec<OsString>) -> Result<T, String> {
    let command = T::augment_args(clap::Command::new("record").no_binary_name(true));
    let matches = command
        .try_get_matches_from(arguments)
        .map_err(|error| error.to_string())?;
    T::from_arg_matches(&matches).map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
pub fn may_record() -> bool {
    scap_screencapturekit::has_permission()
}

#[cfg(not(target_os = "macos"))]
pub fn may_record() -> bool {
    true
}

pub async fn record(args: RecordArgs) -> Result<Option<Answer>, String> {
    if let Some(Worker::SessionRun(worker)) = args.worker {
        return worker.run().await.map(|()| None);
    }
    start(args.start).await.map(Some)
}

async fn start(args: StartArgs) -> Result<Answer, String> {
    if !may_record() {
        return Err(format!("Screen recording is {PERMISSION_HELP}"));
    }
    let interactive = std::io::stdin().is_terminal();
    if args.duration.is_none() && !args.detach && !interactive {
        return Err(
            "Say when to stop: --duration <seconds>, or --detach and later `permanent-share stop`"
                .to_string(),
        );
    }
    if !args.no_upload {
        config::key()?;
    }
    let mut arguments: Vec<OsString> = Vec::new();
    let what = match (&args.screen, &args.window) {
        (Some(wanted), _) => {
            let screens = targets::screens();
            let screen = screens
                .iter()
                .find(|screen| {
                    screen.id.to_string() == *wanted || (wanted == "main" && screen.primary)
                })
                .ok_or_else(|| {
                    format!("There is no screen {wanted}. See `permanent-share targets`")
                })?;
            arguments.extend(["--screen".into(), screen.id.to_string().into()]);
            format!("the whole screen \"{}\"", screen.name)
        }
        (None, Some(wanted)) => {
            let windows = targets::windows();
            let window = windows
                .iter()
                .find(|window| window.id.to_string() == *wanted)
                .ok_or_else(|| {
                    format!("There is no window {wanted}. See `permanent-share targets`")
                })?;
            arguments.extend([
                "--window".into(),
                window.id.to_string().into(),
                "--window-only".into(),
            ]);
            format!("the window \"{}: {}\"", window.owner_name, window.name)
        }
        (None, None) => {
            return Err(
                "Choose what to record: --window <id> or --screen <id>. See `permanent-share targets`"
                    .to_string(),
            );
        }
    };
    let mut sound = Vec::new();
    if let Some(mic) = &args.mic {
        arguments.extend(["--mic".into(), mic.into()]);
        sound.push(format!("the microphone \"{mic}\""));
    }
    if args.system_audio {
        arguments.push("--system-audio".into());
        sound.push("this computer's sound".to_string());
    }
    let sound = if sound.is_empty() {
        " without sound".to_string()
    } else {
        format!(" with {}", sound.join(" and "))
    };
    confirm(args.share.yes, &format!("Record {what}{sound}?"))?;

    let folder = config::home()?.join("recordings");
    config::private_dir(&folder)?;
    let now = chrono::Local::now();
    let recording = folder.join(format!("{}.cap", now.format("%Y-%m-%d %H-%M-%S")));
    if let Some(duration) = args.duration {
        arguments.extend(["--duration".into(), duration.to_string().into()]);
    }
    if args.detach {
        arguments.push("--detach".into());
    }
    arguments.extend([
        "--mode".into(),
        "instant".into(),
        "--no-automations".into(),
        "--path".into(),
        recording.clone().into(),
    ]);
    if args.duration.is_none() && !args.detach {
        eprintln!("Press Enter to stop");
    }
    parse::<record::RecordStart>(arguments)?.run(true).await?;

    if args.detach {
        let started = last_event("started").ok_or("The recording did not start")?;
        let id = started["recordingId"].as_str().unwrap_or_default();
        return Ok(Answer {
            text: format!("Recording {id}. Stop it with `permanent-share stop`"),
            json: json!({ "recordingId": id, "state": "recording" }),
        });
    }
    finish(&recording, args.no_upload, args.share).await
}

pub async fn stop(args: StopArgs) -> Result<Answer, String> {
    let mut arguments: Vec<OsString> = vec!["--timeout".into(), "90".into()];
    if let Some(id) = args.id {
        arguments.extend(["--id".into(), id.into()]);
    }
    parse::<record::RecordStopArgs>(arguments)?
        .run(true)
        .await?;
    let stopped = last_event("stopped").ok_or("The recording did not stop")?;
    let recording = PathBuf::from(stopped["path"].as_str().unwrap_or_default());
    finish(&recording, args.no_upload, args.share).await
}

async fn finish(recording: &Path, keep: bool, mut share: ShareArgs) -> Result<Answer, String> {
    project::validate_project(recording)?;
    let file = project::output_file(recording);
    if keep {
        return Ok(Answer {
            text: file.display().to_string(),
            json: json!({ "file": file, "state": "local" }),
        });
    }
    share.title.get_or_insert_with(|| {
        let name = recording
            .file_stem()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        format!("Recording {name}")
    });
    let answer = share_file(file.clone(), share)
        .await
        .map_err(|error| format!("{error}. The recording is safe in \"{}\"", file.display()))?;
    if answer.json["state"] == "ready" {
        std::fs::remove_dir_all(recording).map_err(|error| {
            format!(
                "Uploaded to {}, but the local copy could not be removed: {error}",
                answer.text
            )
        })?;
    }
    Ok(answer)
}
