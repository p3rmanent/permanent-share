# Permanent Share: contract between the parts

The schema is `db/migrations`. Change it only with a new numbered file. This page is the API. The Mac app, the website and the command line tool all rely on both.

## Words

- **Video**: our record and our link, `https://share.example.com/<id>`. The ID has 15 characters from `0123456789abcdefghjkmnpqrstvwxyz` and never changes.
- **Asset**: one Cap Infra video. A video plays its `current_asset_id`. Trimming adds a new asset, switches to it once it is ready, then deletes the old one at Cap Infra.

## Signing in

A session is a random token. Only its SHA-256 is stored, in `sessions`. `kind` is `web` (cookie), `app` (Mac app) or `key` (personal access key for agents). App and key tokens go in `Authorization: Bearer <token>`. A blocked user or a revoked or expired session answers `401`.

**Mac app**, the format Cap's app already uses:

1. The app opens `GET /api/desktop/session/request?type=api_key&port=<port>&platform=web|desktop&state=<state>`. A `state` that is not 32 to 128 characters of `A-Z a-z 0-9 _ -` answers `400`.
2. Signed out: the site goes through `/login` and returns. Signed in: it asks for one click.
3. The site redirects to `http://127.0.0.1:<port>/?type=api_key&api_key=<token>&user_id=<id>&state=<state>`, or to `permanent-share://signin?...` with the same query when there is no port.

## App API

JSON in and out. Bearer token required. Errors: `{ "error": "<code>" }`. Unknown or foreign videos answer `404`.

| Call | Body | Answer |
|---|---|---|
| `GET /api/app/me` | | `{ id, email, name }` |
| `POST /api/app/videos` | `{ title, clientKey, source? }` | `{ id, url }`. The same `clientKey` returns the same video, so retrying is safe |
| `GET /api/app/videos/:id` | | `{ id, url, title, state, error }` |
| `PATCH /api/app/videos/:id` | `{ title }` | same as `GET` |
| `DELETE /api/app/videos/:id` | | `204`. Also used when a recording is cancelled. The files at Cap Infra follow right after, and are tried again until they are gone |
| `POST /api/app/videos/:id/upload` | `{ restart? }` | `{ capVideoId, token, uploadUrl, expiresAt }` |
| `POST /api/app/videos/:id/uploaded` | `{ durationSeconds?, width?, height? }` | same as `GET` |

`state` is `waiting`, `processing`, `ready`, `failed` or `deleted`. An upload that is not finished after 7 days becomes `failed` with `upload_expired`; `POST …/upload` starts a new one. More than 200 new videos or 300 upload calls in an hour answer `429`.

**Upload order**

1. `POST /api/app/videos` when recording starts. The link exists from now on.
2. `POST …/upload` for a token that works for this one video. Calling it again renews the token for the same upload. `restart: true` drops that upload and starts a new one.
3. Straight to Cap Infra with that token as Bearer, at `<uploadUrl>/initiate`, `/presign-part`, `/complete`, `/abort`. `initiate` takes `{ contentType: "video/mp4" }`; size may be left out. Parts are at least 5 MiB except the last, numbered from 1 without gaps, at most 50 signed per call, and each address works for an hour. Keep every `ETag`. `initiate` returns the open upload if it is under six hours old.
4. `complete` takes `{ uploadId, parts: [{ partNumber, etag, size }], durationInSecs, width, height }`.
5. `POST …/uploaded`, then poll `GET /api/app/videos/:id` until `ready`. Delete the local copy only after that.

Cap Infra connections sometimes stall. Use short timeouts and retry.

## Public

| Call | Answer |
|---|---|
| `GET /api/videos/:id/state` | `{ state, title, hlsUrl, mp4Url, posterUrl, width, height, durationSeconds }`. No sign-in. Addresses only when `ready` |
| `GET /api/videos/:id/captions.vtt` | WebVTT made by us. `404` until the transcript is ready |
| `GET /api/videos/:id/transcript` | `{ status, language, lines: [{ start, end, text }] }`, times in seconds. `status` is `none`, `working`, `ready`, `empty` or `failed`. No sign-in, and only for a video that is not deleted |
| `GET /api/me` | `{ signedIn: true, name, email, pictureUrl }` of the signed-in person's own account, or only `{ signedIn: false }`. Pages for viewers are cached, so they use it in the browser for the account menu and the title field |
| `GET /api/desktop-update/<platform>/<version>` | Needs the app's sign-in, else `401`. `204` when up to date, or `{ version, url, signature, notes }`. `url` works for ten minutes |

The update route and the download page read `update.json` on the private download server: `{ version, archive, dmg, signature, notes }`. `archive` and `dmg` are file names on that server, `version` is `x.y.z`, and the platform is `darwin-aarch64`.

## Styles

Shared style names live in `app/globals.css`: `--bg --surface --text --muted --line --accent --accent-text --danger --radius --font`. Set values only there. Everything else uses the names and keeps its own styles in CSS modules.

## Server code

- `lib/db.ts`: `sql`. `lib/auth.ts`: `currentUser()` for pages, `requestUser(request)` for APIs.
- `lib/videos.ts`: create, read, upload, delete, and `syncAsset`, the only place that marks an asset ready.
- `lib/on-ready.ts`: `onAssetReady(asset)` runs once per asset. Transcription starts here.
- `lib/trim.ts` cuts with ffmpeg in one request, without a temporary file, and uploads while it cuts. The video keeps playing its old asset until the new one is ready.
- `cap_deletions` holds everything that has to go at Cap Infra. Never call its delete directly: use `queueCapDeletion`. `lib/care.ts` runs every hour at `/api/cron/care` and repeats whatever did not finish.
- `lib/transcripts.ts`: one row per asset. AssemblyAI calls `/api/webhooks/assembly`, signed per asset. A missed call is caught when someone opens the transcript, and by `/api/cron/transcripts` every hour. Not more often: each run wakes the free database, which has a monthly limit on awake time. That sweep also starts transcripts that never started, retries failures and removes the text of deleted videos. AssemblyAI's copy is deleted once ours is saved.
- `lib/titles.ts`: once a transcript is saved, a language model at AssemblyAI writes the title from it. `videos.titled_by` says who chose the title: `app`, `ai` or `person`. A title from a person is never replaced. Renaming on the site or with `PATCH`, and every upload from the command line tool, counts as a person. After a trim the title is written again. The hourly transcript check repeats titles that failed.
- `lib/people.ts`: profiles. `/people/me` is your own profile with your videos, `/people/<user id>` a colleague's. Both need sign-in, because they show the email address. `users.name_edited` marks a name the person chose; Google sign-in then only updates the picture. The watch page shows a new name after about a minute.
- Pages for viewers read our database only. Checks with Cap Infra happen after the answer is sent.

## Environment

`DATABASE_URL`, `CAP_SECRET_KEY`, `CAP_WEBHOOK_SECRET`, `ASSEMBLY_API_KEY`, `CRON_SECRET` (Vercel sends it with both hourly checks), `SITE_URL`, and later `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Google sign-in appears by itself when both exist.
