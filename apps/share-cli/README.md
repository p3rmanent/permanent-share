# permanent-share

Upload a video file and get a link anyone can watch. Made for people and for agents. `pshare` is the short name.

```bash
permanent-share upload demo.mp4 --title "New menu" --json
```

```json
{"durationSeconds":26.4,"id":"0123456789abcde","state":"ready","title":"New menu","url":"https://share.example.com/0123456789abcde"}
```

## Install

On a Mac, with Rust, from this repo:

```bash
bun install && bun run cap-setup
PERMANENT_SHARE_SITE=https://share.example.com apps/share-cli/install.sh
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
| `delete <link>` | Deletes one of your videos |
| `key set`, `key status`, `key remove` | The access key |
| `doctor` | Checks the key and the connection |

- The tool asks before it uploads. `--yes` skips the question.
- With `--json`, stdout is one object. When a command fails it is `{"error": "..."}` and the exit code is not 0. Progress goes to stderr.
- If an upload is interrupted, run the same command again. It continues where it stopped.
- It talks only to the Permanent Share server, and to the video storage for the file itself.

The tool does not record. Record with the Mac app, or with any other program, and upload the file.

`PERMANENT_SHARE_SERVER` points the tool at another server, for development. `PERMANENT_SHARE_HOME` moves its folder.

## Skill for Claude Code

This command adds the skill to your own Claude Code:

```bash
mkdir -p ~/.claude/skills && cp -R apps/share-cli/skill/permanent-share ~/.claude/skills/
```

## Code

Tests need the video libraries next to the test build:

```bash
ln -sfn ../Frameworks target/release/Frameworks && cargo test --release -p permanent-share-cli
```
