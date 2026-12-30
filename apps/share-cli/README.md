# permanent-share

Record a window or screen, or take a video file, and get a `share.prmnt.is` link. Made for people and for agents. `pshare` is the short name.

```bash
permanent-share upload demo.mp4 --title "New menu" --json
```

```json
{"durationSeconds":26.4,"id":"0123456789abcde","state":"ready","title":"New menu","url":"https://share.prmnt.is/0123456789abcde"}
```

## Install

On a Mac, with Rust, from this repo:

```bash
bun install && bun run cap-setup && apps/share-cli/install.sh
```

This puts the tool in `~/.permanent-share/app` and links `permanent-share` and `pshare` in `~/.local/bin`.

## Key

Create a key in the library under Settings, then save it. The key is typed hidden, checked, and stored in `~/.permanent-share/key`, readable only by you.

```bash
permanent-share key set
```

`PERMANENT_SHARE_KEY` works too and comes first. A key is never accepted as an argument, because arguments are visible to other programs.

## Use

| Command | What it does |
| --- | --- |
| `upload <file>` | Uploads a video. MOV, M4V, MKV, WebM and AVI are converted to MP4 first |
| `targets` | Lists the screens, windows and microphones |
| `record --window <id> --duration 30` | Records, uploads, prints the link |
| `record --screen main --detach`, then `stop` | Records in the background until you stop it |
| `delete <link>` | Deletes one of your videos |
| `key set`, `key status`, `key remove` | The access key |
| `doctor` | Checks the key, the connection and the recording permission |

- The tool asks before it records and before it uploads. `--yes` skips the questions.
- With `--json`, stdout is one object. When a command fails it is `{"error": "..."}` and the exit code is not 0. Progress goes to stderr.
- If an upload is interrupted, run the same command again. It continues where it stopped.
- A recording is deleted from this computer once the video plays. `record --no-upload` keeps it here and does not upload it.
- It talks only to the Permanent Share server, and to the video storage for the file itself.

macOS gives the screen permission to the program the command runs in, such as Terminal. The tool never asks for it. `permanent-share doctor` says whether it is there and how to allow it.

`PERMANENT_SHARE_SERVER` points the tool at another server, for development. `PERMANENT_SHARE_HOME` moves its folder.

## Skill for Claude Code

This command adds the skill to your own Claude Code:

```bash
mkdir -p ~/.claude/skills && cp -R apps/share-cli/skill/permanent-share ~/.claude/skills/
```

## Code

`record.rs`, `targets.rs`, `session.rs`, `instant_integrity.rs` and `file_identity.rs` are used directly from [Cap's tool](../cli) and stay unchanged. The commands that talk to Cap's cloud are not part of this program.

Tests need the video libraries next to the test build:

```bash
ln -sfn ../Frameworks target/release/Frameworks && cargo test --release -p permanent-share-cli
```
