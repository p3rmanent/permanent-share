use std::{
    io::{IsTerminal, Read, Write},
    path::{Path, PathBuf},
};

const KEY_VARIABLE: &str = "PERMANENT_SHARE_KEY";
const SERVER_VARIABLE: &str = "PERMANENT_SHARE_SERVER";
const DEFAULT_SERVER: &str = match option_env!("PERMANENT_SHARE_SITE") {
    Some(url) => url,
    None => "https://share.example.com",
};
const HOME_VARIABLE: &str = "PERMANENT_SHARE_HOME";

pub fn home() -> Result<PathBuf, String> {
    if let Some(home) = std::env::var_os(HOME_VARIABLE).filter(|value| !value.is_empty()) {
        return std::path::absolute(PathBuf::from(home)).map_err(|error| error.to_string());
    }
    dirs::home_dir()
        .map(|home| home.join(".permanent-share"))
        .ok_or_else(|| "Could not find your home folder".to_string())
}

pub fn private_dir(path: &Path) -> Result<(), String> {
    let mut builder = std::fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder
        .create(path)
        .map_err(|error| format!("Could not create {}: {error}", path.display()))
}

pub fn write_private(path: &Path, content: &[u8]) -> Result<(), String> {
    let describe = |error: std::io::Error| format!("Could not write {}: {error}", path.display());
    if let Some(parent) = path.parent() {
        private_dir(parent)?;
    }
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4().simple()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = options
        .open(&temporary)
        .and_then(|mut file| {
            file.write_all(content)?;
            file.sync_all()
        })
        .and_then(|()| std::fs::rename(&temporary, path));
    if written.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    written.map_err(describe)
}

pub fn server() -> Result<String, String> {
    match std::env::var(SERVER_VARIABLE) {
        Ok(value) if !value.trim().is_empty() => check_server(&value),
        _ => Ok(DEFAULT_SERVER.to_string()),
    }
}

fn check_server(value: &str) -> Result<String, String> {
    let url = reqwest::Url::parse(value.trim())
        .map_err(|_| format!("{SERVER_VARIABLE} is not a web address"))?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    let plain = url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none();
    if !plain || !(url.scheme() == "https" || (local && url.scheme() == "http")) {
        return Err(format!(
            "{SERVER_VARIABLE} must be a plain https address, or http on this computer"
        ));
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

pub fn key_file() -> Result<PathBuf, String> {
    Ok(home()?.join("key"))
}

fn check_key(value: &str) -> Result<String, String> {
    let key = value.trim();
    if key.len() < 20
        || !key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err("That does not look like a Permanent Share key".to_string());
    }
    Ok(key.to_string())
}

fn read_key_file(path: &Path) -> Result<Option<String>, String> {
    let mut file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("Could not read {}: {error}", path.display())),
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let metadata = file.metadata().map_err(|error| error.to_string())?;
        if metadata.mode() & 0o077 != 0 || metadata.uid() != unsafe { libc::geteuid() } {
            return Err(format!(
                "Other people on this computer can read {0}. Run: chmod 600 {0}",
                path.display()
            ));
        }
    }
    let mut value = String::new();
    file.read_to_string(&mut value)
        .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    check_key(&value).map(Some)
}

pub struct Key {
    pub value: String,
    pub source: &'static str,
}

pub fn key() -> Result<Key, String> {
    if let Ok(value) = std::env::var(KEY_VARIABLE)
        && !value.trim().is_empty()
    {
        return Ok(Key {
            value: check_key(&value)?,
            source: "environment",
        });
    }
    read_key_file(&key_file()?)?
        .map(|value| Key {
            value,
            source: "file",
        })
        .ok_or_else(|| {
            format!(
                "No access key. Create one at {}/settings, then run `permanent-share key set`",
                server().unwrap_or_else(|_| DEFAULT_SERVER.to_string())
            )
        })
}

pub fn read_new_key() -> Result<String, String> {
    let value = if std::io::stdin().is_terminal() {
        rpassword::prompt_password("Paste the key (it stays hidden): ")
            .map_err(|error| error.to_string())?
    } else {
        let mut value = String::new();
        std::io::stdin()
            .take(4096)
            .read_to_string(&mut value)
            .map_err(|error| error.to_string())?;
        value
    };
    check_key(&value)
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

pub fn video_id(value: &str) -> Result<String, String> {
    let server = server()?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_https_or_this_computer_may_receive_the_key() {
        assert_eq!(
            check_server("https://share.example.com/").unwrap(),
            "https://share.example.com"
        );
        assert!(check_server("http://localhost:4304").is_ok());
        for value in [
            "http://share.example.com",
            "https://user:pass@share.example.com",
            "https://share.example.com/?a=b",
            "ftp://localhost",
            "share.example.com",
        ] {
            assert!(check_server(value).is_err(), "{value}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_key_file_others_can_read_is_refused() {
        use std::os::unix::fs::PermissionsExt;
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("key");
        assert!(read_key_file(&path).unwrap().is_none());
        write_private(&path, b"abcdefghijklmnopqrstuvwxyz\n").unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(
            read_key_file(&path).unwrap().unwrap(),
            "abcdefghijklmnopqrstuvwxyz"
        );
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert!(read_key_file(&path).is_err());
    }

    #[test]
    fn only_our_own_links_name_a_video() {
        let id = "0123456789abcde";
        assert_eq!(video_id(id).unwrap(), id);
        assert_eq!(
            video_id(&format!("{}/{id}", server().unwrap())).unwrap(),
            id
        );
        assert!(video_id(&format!("https://example.com/{id}")).is_err());
        assert!(video_id("../me").is_err());
    }
}
