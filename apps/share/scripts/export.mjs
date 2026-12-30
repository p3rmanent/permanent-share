import "./env.mjs";
import { execFileSync } from "node:child_process";
import {
	createWriteStream,
	existsSync,
	mkdirSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { neon } from "@neondatabase/serverless";
import ffmpegPath from "ffmpeg-static";

process.umask(0o077);
const database = new URL(
	process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
);
const name = decodeURIComponent(database.pathname.slice(1));
const folder = join(
	process.argv[2] ?? join(homedir(), "permanent-share", "backups"),
	name,
);
const videosFolder = join(folder, "videos");
const dumpsFolder = join(folder, "database");
mkdirSync(videosFolder, { recursive: true });
mkdirSync(dumpsFolder, { recursive: true });

const sql = neon(process.env.DATABASE_URL);

async function download(url, file) {
	const part = `${file}.part`;
	for (let attempt = 1; ; attempt++) {
		try {
			const have = existsSync(part) ? statSync(part).size : 0;
			const response = await fetch(url, {
				headers: have ? { Range: `bytes=${have}-` } : {},
				signal: AbortSignal.timeout(30 * 60_000),
			});
			if (response.status === 416) {
				rmSync(part);
				throw new Error("The unfinished file did not fit, starting again");
			}
			if (!response.ok || !response.body) {
				throw new Error(`The download answered ${response.status}`);
			}
			const resumed = response.status === 206;
			const length = Number(response.headers.get("content-length"));
			if (!length) throw new Error("The size of the video is not known");
			await pipeline(
				Readable.fromWeb(response.body),
				createWriteStream(part, { flags: resumed ? "a" : "w" }),
			);
			const size = statSync(part).size;
			if (size !== length + (resumed ? have : 0)) {
				throw new Error("The download is not complete");
			}
			renameSync(part, file);
			return size;
		} catch (error) {
			if (attempt === 4) throw error;
			await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
		}
	}
}

function postgresTool(tool, serverMajor) {
	const folders = [
		process.env.PG_BIN,
		"/opt/homebrew/opt/libpq/bin",
		"/usr/local/opt/libpq/bin",
	].filter(Boolean);
	for (const path of [...folders.map((bin) => join(bin, tool)), tool]) {
		try {
			const text = execFileSync(path, ["--version"], { encoding: "utf8" });
			if (Number(/(\d+)/.exec(text)?.[1]) >= serverMajor) return path;
		} catch {}
	}
	throw new Error(
		`${tool} ${serverMajor} or newer is missing. Run: brew install libpq`,
	);
}

const videos = await sql`
	SELECT v.id, v.title, u.name AS owner, f.name AS folder, v.created_at AS created,
		a.id AS asset, a.duration_seconds AS seconds, a.mp4_url AS address
	FROM videos v JOIN assets a ON a.id = v.current_asset_id AND a.status = 'ready'
	JOIN users u ON u.id = v.owner_id LEFT JOIN folders f ON f.id = v.folder_id
	WHERE v.deleted_at IS NULL ORDER BY v.created_at`;

const index = [];
const failed = [];
let added = 0;
for (const { address, asset, ...video } of videos) {
	const file = `${video.id}-${asset}.mp4`;
	const path = join(videosFolder, file);
	try {
		if (!existsSync(path)) {
			if (!address) throw new Error("Cap Infra has no MP4 for it yet");
			const bytes = await download(address, path);
			added += 1;
			console.log(`Saved ${file}, ${(bytes / 1e6).toFixed(1)} MB`);
		}
		index.push({ ...video, file: `videos/${file}` });
	} catch (error) {
		failed.push(video.id);
		console.error(`${video.id} was not saved: ${error.message}`);
	}
}
writeFileSync(
	join(folder, "videos.json"),
	`${JSON.stringify(index, null, "\t")}\n`,
);

const [{ version }] =
	await sql`SELECT current_setting('server_version_num')::int / 10000 AS version`;
const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
const dump = join(dumpsFolder, `${stamp}.dump`);
execFileSync(
	postgresTool("pg_dump", version),
	["--format=custom", "--no-owner", "--no-privileges", `--file=${dump}`],
	{
		stdio: ["ignore", "inherit", "inherit"],
		env: {
			...process.env,
			PGHOST: database.hostname,
			PGPORT: database.port || "5432",
			PGUSER: decodeURIComponent(database.username),
			PGPASSWORD: decodeURIComponent(database.password),
			PGDATABASE: name,
			PGSSLMODE: "require",
		},
	},
);
const tables = execFileSync(
	postgresTool("pg_restore", version),
	["--list", dump],
	{ encoding: "utf8" },
)
	.split("\n")
	.filter((line) => line.includes("TABLE DATA")).length;
if (tables === 0) throw new Error("The database dump is empty");

const newest = index.at(-1);
if (newest) {
	execFileSync(
		ffmpegPath,
		[
			...["-v", "error", "-xerror", "-i", join(folder, newest.file)],
			...["-map", "0:v:0", "-f", "null", "-"],
		],
		{ stdio: "inherit" },
	);
	console.log(`Played ${newest.file} from start to end without an error.`);
}
console.log(
	`${index.length} videos saved in ${folder}, ${added} of them new. Database dump with ${tables} tables.`,
);
if (failed.length > 0) {
	console.error(`${failed.length} videos are missing: ${failed.join(", ")}`);
	process.exit(1);
}
