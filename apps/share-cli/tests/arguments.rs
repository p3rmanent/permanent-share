use std::process::Command;

#[test]
fn the_key_is_never_an_argument() {
    let home = tempfile::tempdir().unwrap();
    for arguments in [
        vec!["key", "set", "secret"],
        vec!["upload", "a.mp4", "--key", "secret"],
        vec!["doctor", "--key=secret"],
    ] {
        let result = Command::new(env!("CARGO_BIN_EXE_permanent-share"))
            .args(&arguments)
            .env("PERMANENT_SHARE_HOME", home.path())
            .output()
            .unwrap();
        assert_eq!(result.status.code(), Some(2), "{arguments:?}");
    }
}
