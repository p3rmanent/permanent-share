# Permanent Share

A tool for recording a screen and sharing it as a link. Record in the Mac app, stop, and `https://share.example.com/<id>` plays for anyone who has it.

This folder is the website: the watch page, the library, sign-in, trimming, transcripts and the API the Mac app uses. The Mac app is in [`apps/desktop-gpui`](../desktop-gpui). Both are built on [Cap](https://github.com/CapSoftware/Cap).

| Part | Where it runs |
|---|---|
| Website | Vercel, Frankfurt |
| Video files, conversion, playback | [Cap Infra](https://cap.so), through its API |
| Database | Neon Postgres |
| Transcripts and automatic titles | AssemblyAI, on its EU servers |

How the parts talk to each other is in [docs/CONTRACT.md](docs/CONTRACT.md).

## Run it

You need Node 22 or newer, [Bun](https://bun.sh), a Postgres database at Neon and a Cap Infra key.

```bash
cd apps/share
bun install
bun run migrate
bun run dev
```

Put the settings in `.env.local`, which git ignores:

| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon address, pooled |
| `DATABASE_URL_UNPOOLED` | Neon address, direct. Only for the scripts |
| `CAP_SECRET_KEY` | Cap Infra key |
| `CAP_WEBHOOK_SECRET` | Signs Cap Infra's messages to us. `bun run create-webhook` makes it |
| `ASSEMBLY_API_KEY` | AssemblyAI key. Titles use its LLM Gateway, which the free tier does not include. Without access, videos keep the name the app gave them |
| `CRON_SECRET` | Long random text. Vercel sends it with the scheduled checks |
| `SITE_URL` | `http://localhost:3000` here, your own address live |
| `SIGN_IN_DOMAIN` | The only email domain Google sign-in accepts. Without it Google sign-in is off |
| `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_COMPANY_URL` | Name in page titles and the header, and where the header links |
| `NEXT_PUBLIC_LOGO_SVG` | Logo as one `<svg viewBox="0 0 w h">…</svg>`. Uses the text colour |
| `NEXT_PUBLIC_SOURCE_URL` | Repository with the code you run. The Source link uses it |
| `DOWNLOADS_URL`, `DOWNLOADS_SECRET` | Address and shared secret of the server with the built Mac app, see [downloads](downloads). Without them there is no download |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in, see below |
| `TALK_TO_US_URL`, `TALK_TO_US_LABEL` | Optional link on the watch page |

Never develop against the live database. `node scripts/dev-db.mjs <name>` makes a separate one and writes `.env.local`.

Checks:

```bash
bun run typecheck
bun run test
```

`bun run test:site` also tests sign-in and server care. It needs the site running locally, a development database, and `GOOGLE_CLIENT_ID=fake-client`, `GOOGLE_CLIENT_SECRET=fake-secret` and `GOOGLE_FAKE_ISSUER=http://localhost:4312` in `.env.local`. The tests start that stand-in for Google themselves.

## Deploy

1. Merge into the `permanent` branch and push it.
2. If `db/migrations` has a new file, run `bun run migrate` with the live `DATABASE_URL`.
3. Run `bash scripts/deploy.sh`. It refuses code that is not pushed, because the public source has to match what runs.

Two scheduled checks run every hour, set in `vercel.json`. `/api/cron/care` repeats failed deletions, catches videos whose "ready" message got lost, and gives up on uploads after 7 days. `/api/cron/transcripts` does the same for transcripts.

Trimming runs for up to 30 minutes in one function, which needs Vercel Pro with Fluid compute. The part you keep can be up to 20 minutes long. Parts over 10 minutes are saved at 30 frames per second at most.

## Sign people in

**Private link**, works without Google. It can be used once and expires after 7 days. A number at the end sets other hours:

```bash
bun run sign-in-link name@example.com "First Last"
```

**Google**, for everyone at `SIGN_IN_DOMAIN`:

1. In Google Cloud, set up the OAuth consent screen as **Internal**.
2. Create an OAuth client of type **Web application** with the redirect address `https://share.example.com/api/auth/callback/google`.
3. Add its two values to Vercel as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then deploy.

The button appears by itself. Until then the sign-in page asks people to get a private link. Anyone who used a private link before keeps their videos, because the address is the same.

## Block someone

```bash
bun run person block name@example.com
bun run person unblock name@example.com
```

Blocking ends every browser, Mac app and access key session at once and stops new sign-ins. Their videos stay and keep playing. Run it with the live `DATABASE_URL`.

## Export everything

```bash
brew install libpq
bun run export
```

This saves every MP4, a list of the videos and a database dump to `~/permanent-share/backups/<database>`. Run it again whenever you like, also after a failed download: it only downloads what is new. It copies the database that `DATABASE_URL` points to, so use the live one.

Backups are never deleted by the script. A video that was trimmed or deleted later is still in an older backup. Delete it there too if it has to be gone.

To read a dump: `pg_restore --dbname=<empty database> <file>.dump`.

## Credit check

Cap Infra is prepaid. `.github/workflows/share-credit.yml` checks the credit every morning and fails when less than $5 is left or uploads are blocked. GitHub then emails whoever last changed its schedule. When the credit runs out, Cap Infra stops uploads first and playback later. The same check by hand: `bun run check-credit`.

## Licences

The code is under the [AGPL-3.0](../../LICENSE), like Cap, with some parts under the [MIT licence](../../licenses/LICENSE-MIT). Cap's copyright notices stay in place. If you run a changed version for others, you have to offer them its source.

**Not covered by those licences:** the name Permanent Share, and any company name and logo you see on a running copy.
