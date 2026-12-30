---
name: permanent-share
description: Turn a video file or a short screen recording into a share.prmnt.is link with the permanent-share command line tool. Use when someone wants to share a video, demo, bug or walkthrough as a link, or asks to record a window or screen to show it to others.
---

# Permanent Share

`permanent-share` (short: `pshare`) uploads a video, or records the screen, and prints a link. Anyone who has the link can watch, without an account.

## Rules

1. **Ask before you record.** Say which window or screen, with which sound, and for how long. Wait for a yes.
2. **Ask before you upload.** Say which file and which title. Wait for a yes. One yes may cover both when you asked about both.
3. Pass `--yes` only after that yes. It is for this one video, not for later ones.
4. **Never record private material**: messages, email, calendars, password managers, keys, bank or customer data, or other people in a call. Record one window, not the whole screen, unless the person asked for the whole screen. Prefer test data.
5. If something private got into a recording, do not upload it. If it is uploaded already, tell the person at once and offer to delete it.
6. Never print, ask for or pass on the access key. The person enters it themselves.
7. Never try to get around the macOS screen permission. Tell the person how to allow it.

## Check first

```bash
permanent-share doctor --json
```

- Command not found: from the Permanent Share repo, `bun install && bun run cap-setup && apps/share-cli/install.sh`. Ask before you install.
- `canUpload` is false: ask the person to create a key in the library at https://share.prmnt.is under Settings, and to run `permanent-share key set` in their own terminal.
- `canRecord` is false: `recordProblem` says what the person has to allow. Uploading files works without it.

## Upload a file

```bash
permanent-share upload demo.mp4 --title "New menu" --yes --json
```

The answer has `url`, `id`, `title`, `state` and `durationSeconds`. Give the person the `url`. When `state` is `ready`, the video plays. When it is `processing`, the link works already and the page starts the video by itself.

MOV, M4V, MKV, WebM and AVI are converted first. Choose a title that says what the video shows, because viewers see it.

## Record

Find the window:

```bash
permanent-share targets --json
```

For a fixed time:

```bash
permanent-share record --window <id> --duration 20 --title "New menu" --yes --json
```

While you do something in the window:

```bash
permanent-share record --window <id> --detach --yes --json
permanent-share stop --title "New menu" --yes --json
```

- Always stop what you started, also when your other work fails.
- Sound is off by default. Add `--mic "<name>"` or `--system-audio` only when the person wants it.
- To let the person look first, add `--no-upload` to `record` or `stop`. It prints the `file`. Upload that file after their yes.

## When it fails

- Failures print `{"error": "..."}` and the exit code is not 0. The text says what to do.
- Interrupted upload: run the same command again. It continues, and does not make a second video.
- Delete a video, after the person agrees: `permanent-share delete <link> --yes --json`.
