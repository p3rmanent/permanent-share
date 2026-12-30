import "./server-modules.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { neon } from "@neondatabase/serverless";
import { newId, newVideoId } from "../lib/ids.ts";

// Runs the real server code against the development database and a local
// stand-in for Cap Infra that can fail on request:
// SITE_TEST=1 node --env-file=.env.local --test --experimental-strip-types tests/care.test.ts
const skip =
	!process.env.SITE_TEST ||
	!process.env.SITE_URL?.startsWith("http://localhost:");

type Shared = {
	afterWork: (() => unknown)[];
	readyAssets: string[];
	refreshed: string[];
};
const shared = globalThis as unknown as Shared;
shared.afterWork = [];
shared.readyAssets = [];
shared.refreshed = [];

const cap = {
	down: false,
	deleted: [] as string[],
	status: new Map<string, Record<string, unknown>>(),
};
const owner = newId();
let origin = "";
let videos: typeof import("../lib/videos.ts");
let care: typeof import("../lib/care.ts");
let deletions: typeof import("../lib/deletions.ts");
let trim: typeof import("../lib/trim.ts");

const server = createServer((request, response) => {
	const { pathname } = new URL(request.url ?? "", "http://cap");
	const send = (status: number, body: unknown) => {
		response.writeHead(status, { "content-type": "application/json" });
		response.end(JSON.stringify(body));
	};
	request.resume();
	const id = /\/videos\/([^/]+)/.exec(pathname)?.[1] ?? "";
	if (cap.down) return send(503, { code: "down" });
	if (pathname.endsWith("/uploads")) {
		const videoId = `cap_${newId()}`;
		const uploadUrl = `${origin}/upload`;
		return send(200, {
			data: { videoId, uploadUrl, token: "t", expiresAt: "" },
		});
	}
	if (pathname === "/upload/initiate") return send(200, { uploadId: "u" });
	if (request.method === "DELETE") {
		cap.deleted.push(id);
		return send(200, { data: {} });
	}
	const status = cap.status.get(id);
	return status ? send(200, { data: status }) : send(404, { code: "missing" });
});

const db = (text: string, values: unknown[] = []) =>
	neon(process.env.DATABASE_URL ?? "").query(text, values);

const deletionOf = async (capId: string) =>
	(
		await db(
			"SELECT attempts, last_error, done_at IS NOT NULL AS done, next_try_at > now() AS later FROM cap_deletions WHERE cap_id = $1",
			[capId],
		)
	)[0];

async function addVideo(asset: { status: string; age?: string; mp4?: string }) {
	const video = newVideoId();
	const id = newId();
	const capId = `cap_${id}`;
	await db("INSERT INTO videos (id, owner_id, title) VALUES ($1, $2, 'Test')", [
		video,
		owner,
	]);
	await db(
		`INSERT INTO assets (id, video_id, kind, cap_id, status, duration_seconds, mp4_url, hls_url, poster_url, created_at)
		VALUES ($1, $2, 'original', $3, $4, 30, $5, $5, $5, now() - $6::interval)`,
		[id, video, capId, asset.status, asset.mp4 ?? null, asset.age ?? "0"],
	);
	if (asset.status === "ready") {
		await db("UPDATE videos SET current_asset_id = $1 WHERE id = $2", [
			id,
			video,
		]);
	}
	return { video, id, capId };
}

const load = async (id: string) => {
	const video = await videos.getVideo(id);
	assert.ok(video);
	return video;
};

const ready = (id: string) => ({
	id,
	status: "ready",
	errorReason: null,
	width: 1920,
	height: 1080,
	duration: 12,
	hlsUrl: `${origin}/new.m3u8`,
	mp4Url: `${origin}/new.mp4`,
	posterUrl: `${origin}/new.jpg`,
	outputs: { hls: "ready", mp4: "ready" },
});

before(async () => {
	if (skip) return;
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	process.env.CAP_API_ORIGIN = origin;
	videos = await import("../lib/videos.ts");
	care = await import("../lib/care.ts");
	deletions = await import("../lib/deletions.ts");
	trim = await import("../lib/trim.ts");
	await db("INSERT INTO users (id, email, name) VALUES ($1, $2, 'Care')", [
		owner,
		`test-care-${owner}@permanent.is`,
	]);
});

beforeEach(() => {
	cap.down = false;
	cap.deleted = [];
	shared.afterWork.length = 0;
	shared.readyAssets.length = 0;
	shared.refreshed.length = 0;
});

after(async () => {
	if (skip) return;
	server.closeAllConnections();
	server.close();
	await db("DELETE FROM cap_deletions WHERE cap_id LIKE 'cap\\_%'");
	await db("DELETE FROM videos WHERE owner_id = $1", [owner]);
	await db("DELETE FROM users WHERE id = $1", [owner]);
});

test("a failed deletion is kept and tried again", { skip }, async () => {
	const { video, capId } = await addVideo({ status: "ready", mp4: "x" });
	cap.down = true;
	await videos.deleteVideo(video);
	assert.deepEqual(shared.refreshed, [`/${video}`]);
	await shared.afterWork[0]?.();
	assert.equal((await load(video)).state, "deleted");
	const kept = await deletionOf(capId);
	assert.equal(kept?.done, false);
	assert.equal(kept?.later, true);
	assert.match(String(kept?.last_error), /503/);

	cap.down = false;
	await deletions.runCapDeletions();
	assert.equal((await deletionOf(capId))?.done, false, "waits for its turn");
	await db("UPDATE cap_deletions SET next_try_at = now() WHERE cap_id = $1", [
		capId,
	]);
	await care.takeCare();
	assert.equal((await deletionOf(capId))?.done, true);
	assert.ok(cap.deleted.includes(capId));
});

test(
	"a missed webhook is made up for, a repeated one does nothing",
	{
		skip,
	},
	async () => {
		const { video, id, capId } = await addVideo({ status: "processing" });
		cap.status.set(capId, ready(capId));
		await care.takeCare();
		assert.equal((await load(video)).state, "ready");
		await videos.syncByCapId(capId);
		await videos.syncByCapId(capId);
		assert.deepEqual(shared.readyAssets, [id]);
	},
);

test("an upload that never finishes ends after a week", { skip }, async () => {
	const old = await addVideo({ status: "uploading", age: "8 days" });
	const recent = await addVideo({ status: "uploading", age: "6 days" });
	for (const { capId } of [old, recent]) {
		cap.status.set(capId, { ...ready(capId), status: "uploading" });
	}
	await care.takeCare();
	assert.equal((await load(old.video)).error, "upload_expired");
	assert.equal((await load(recent.video)).state, "waiting");
	assert.ok(cap.deleted.includes(old.capId));
	assert.ok(!cap.deleted.includes(recent.capId));
});

test("a failed trim leaves the original playing", { skip }, async () => {
	const { video, id, capId } = await addVideo({
		status: "ready",
		mp4: `${origin}/videos/missing`,
	});
	const job = await trim.openTrim(await load(video), 5, 15);
	assert.ok(typeof job !== "string");
	assert.equal(
		await trim.openTrim(await load(video), 5, 15),
		"already_trimming",
	);
	await trim.runTrim(job, 60_000);
	const after = await load(video);
	assert.equal(after.state, "ready");
	assert.equal(after.asset?.id, id);
	assert.equal((await trim.latestTrim(video))?.status, "failed");
	assert.ok(!cap.deleted.includes(capId));
	const [left] = await db("SELECT cap_id FROM assets WHERE id = $1", [
		job.assetId,
	]);
	assert.ok(await deletionOf(String(left?.cap_id)), "its upload is removed");
});

test("a trim whose server died is ended", { skip }, async () => {
	const { video, id } = await addVideo({ status: "ready", mp4: "x" });
	const job = await trim.openTrim(await load(video), 5, 15);
	assert.ok(typeof job !== "string");
	await db(
		"UPDATE assets SET heartbeat_at = now() - interval '6 minutes' WHERE id = $1",
		[job.assetId],
	);
	await care.takeCare();
	assert.equal((await trim.latestTrim(video))?.error, "interrupted");
	assert.equal((await load(video)).asset?.id, id);
});

test(
	"a finished trim replaces and deletes the original",
	{
		skip,
	},
	async () => {
		const { video, id, capId } = await addVideo({ status: "ready", mp4: "x" });
		const job = await trim.openTrim(await load(video), 5, 15);
		assert.ok(typeof job !== "string");
		const newCap = `cap_${job.assetId}`;
		await db(
			"UPDATE assets SET cap_id = $1, status = 'processing' WHERE id = $2",
			[newCap, job.assetId],
		);
		cap.status.set(newCap, ready(newCap));
		await videos.syncByCapId(newCap);
		assert.equal((await load(video)).asset?.id, job.assetId);
		const [old] = await db("SELECT status, mp4_url FROM assets WHERE id = $1", [
			id,
		]);
		assert.deepEqual(old, { status: "deleted", mp4_url: null });
		assert.ok(cap.deleted.includes(capId));
		assert.deepEqual(shared.readyAssets, [job.assetId]);
		assert.deepEqual(shared.refreshed, [`/${video}`]);
	},
);
