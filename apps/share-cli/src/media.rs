use std::{
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use crate::config;

const CONVERTIBLE: [&str; 5] = ["mov", "m4v", "mkv", "webm", "avi"];

#[derive(Debug, Clone)]
pub struct VideoInfo {
    pub seconds: f64,
    pub width: u32,
    pub height: u32,
}

fn is_mp4(path: &Path) -> Result<bool, String> {
    let mut head = [0; 12];
    let mut file = std::fs::File::open(path)
        .map_err(|error| format!("Could not open {}: {error}", path.display()))?;
    if file.read_exact(&mut head).is_err() {
        return Ok(false);
    }
    Ok(&head[4..8] == b"ftyp" && &head[8..12] != b"qt  ")
}

struct Probe {
    info: VideoInfo,
    copyable: bool,
}

fn probe(path: &Path) -> Result<Probe, String> {
    use ffmpeg::{codec::Id, media::Type};
    let unreadable = |_| {
        format!(
            "{} is not a video this tool can read. It may be damaged or incomplete",
            path.display()
        )
    };
    let input = ffmpeg::format::input(path).map_err(unreadable)?;
    let stream = input
        .streams()
        .best(Type::Video)
        .ok_or_else(|| format!("{} has no picture", path.display()))?;
    let codec = stream.parameters().id();
    let picture = ffmpeg::codec::context::Context::from_parameters(stream.parameters())
        .and_then(|context| context.decoder().video())
        .map_err(unreadable)?;
    let audio = input
        .streams()
        .best(Type::Audio)
        .map(|stream| stream.parameters().id());
    let seconds = if input.duration() > 0 {
        input.duration() as f64 / f64::from(ffmpeg::ffi::AV_TIME_BASE)
    } else {
        stream.duration().max(0) as f64 * f64::from(stream.time_base())
    };
    Ok(Probe {
        info: VideoInfo {
            seconds,
            width: picture.width(),
            height: picture.height(),
        },
        copyable: codec == Id::H264 && audio.is_none_or(|audio| audio == Id::AAC),
    })
}

fn on_path(name: &str) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|folder| folder.join(name))
        .find(|file| file.is_file())
}

fn convert(path: &Path, extension: &str, target: &Path) -> Result<(), String> {
    let mut command = if let Some(ffmpeg) = on_path("ffmpeg") {
        let mut command = Command::new(ffmpeg);
        command
            .args(["-v", "error", "-nostdin", "-y", "-i"])
            .arg(path)
            .args(["-map", "0:v:0", "-map", "0:a:0?"]);
        if probe(path).is_ok_and(|probe| probe.copyable) {
            command.args(["-c", "copy"]);
        } else {
            command.args([
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                "-vf",
                "scale=trunc(iw/2)*2:trunc(ih/2)*2",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            ]);
        }
        command.args(["-movflags", "+faststart"]).arg(target);
        command
    } else if cfg!(target_os = "macos") && matches!(extension, "mov" | "m4v") {
        let mut command = Command::new("/usr/bin/avconvert");
        command
            .args(["--preset", "PresetHighestQuality", "--replace", "--source"])
            .arg(path)
            .arg("--output")
            .arg(target);
        command
    } else {
        return Err(format!(
            "A .{extension} file has to be converted to MP4 first. Install ffmpeg (brew install ffmpeg) and try again"
        ));
    };
    let result = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .output()
        .map_err(|error| format!("Could not start the conversion: {error}"))?;
    if result.status.success() && is_mp4(target).unwrap_or(false) {
        return Ok(());
    }
    let details = String::from_utf8_lossy(&result.stderr);
    Err(format!(
        "Could not convert {} to MP4. {}",
        path.display(),
        details.lines().last().unwrap_or_default()
    ))
}

pub struct Prepared {
    pub file: PathBuf,
    pub info: VideoInfo,
    pub converted: bool,
}

pub fn prepare(path: &Path, id: &str) -> Result<Prepared, String> {
    let metadata = std::fs::metadata(path)
        .map_err(|error| format!("Could not open {}: {error}", path.display()))?;
    if !metadata.is_file() || metadata.len() == 0 {
        return Err(format!("{} is not a video file", path.display()));
    }
    let (file, converted) = if is_mp4(path)? {
        (path.to_path_buf(), false)
    } else {
        let extension = path
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !CONVERTIBLE.contains(&extension.as_str()) {
            return Err(format!(
                "{} is not a video file this tool takes. Use MP4, MOV, MKV, WebM or AVI",
                path.display()
            ));
        }
        let folder = config::home()?.join("converted");
        config::private_dir(&folder)?;
        let target = folder.join(format!("{id}.mp4"));
        if !target.exists() {
            eprintln!("Converting to MP4 first...");
            let partial = folder.join(format!("{id}.partial.mp4"));
            let result = convert(path, &extension, &partial).and_then(|()| {
                std::fs::rename(&partial, &target).map_err(|error| error.to_string())
            });
            if result.is_err() {
                let _ = std::fs::remove_file(&partial);
            }
            result?;
        }
        (target, true)
    };
    let info = probe(&file)?.info;
    if !info.seconds.is_finite() || info.seconds <= 0.0 {
        return Err(format!("{} has no length", path.display()));
    }
    Ok(Prepared {
        file,
        info,
        converted,
    })
}
