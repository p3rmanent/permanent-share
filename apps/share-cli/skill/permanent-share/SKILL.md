---
name: permanent-share
description: Upload a video file and get a link anyone can watch with the permanent-share command line tool. Use when someone wants to share a video, demo, bug or walkthrough as a link.
---

# Permanent Share

`permanent-share` (short: `pshare`) uploads a video file and prints a link. Anyone who has the link can watch, without an account.

## Rules

1. **Ask before you upload.** Say which file and which title. Wait for a yes.
2. Pass `--yes` only after that yes. It is for this one video, not for later ones.
3. The tool does not record. If a video has to be made first with another tool, **ask before you record**: say which window, with which sound, and for how long.
4. **Never record or upload private material**: messages, email, calendars, password managers, keys, bank or customer data, or other people in a call. Prefer one window with test data over the whole screen.
5. If something private was uploaded, tell the person at once and offer to delete it.
6. Never print, ask for or pass on the access key. The person enters it themselves.

## Check first

```bash
permanent-share doctor --json
```

- Command not found: from the Permanent Share repo, `bun install && bun run cap-setup && apps/share-cli/install.sh`. Ask before you install.
- `canUpload` is false: ask the person to create a key in the library of their Permanent Share site, under Settings, and to run `permanent-share key set` in their own terminal.

## Upload a file

```bash
permanent-share upload demo.mp4 --title "New menu" --yes --json
```

The answer has `url`, `id`, `title`, `state` and `durationSeconds`. Give the person the `url`. When `state` is `ready`, the video plays. When it is `processing`, the link works already and the page starts the video by itself.

MOV, M4V, MKV, WebM and AVI are converted first. Choose a title that says what the video shows, because viewers see it.

## When it fails

- Failures print `{"error": "..."}` and the exit code is not 0. The text says what to do.
- Interrupted upload: run the same command again. It continues, and does not make a second video.
- Delete a video, after the person agrees: `permanent-share delete <link> --yes --json`.
