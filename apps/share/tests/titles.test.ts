import "./server-modules.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { neon } from "@neondatabase/serverless";
import { newId, newVideoId } from "../lib/ids.ts";

const skip =
	!process.env.SITE_TEST ||
	!process.env.SITE_URL?.startsWith("http://localhost:");

const shared = globalThis as unknown as { refreshed: string[] };
shared.refreshed = [];

const model = { refuses: false, answer: "Fixing the search filter", asked: 0 };
const owner = newId();
let titles: typeof import("../lib/titles.ts");
let videos: typeof import("../lib/videos.ts");

const server = createServer((request, response) => {
	request.resume();
	model.asked++;
	response.writeHead(model.refuses ? 400 : 200, {
		"content-type": "application/json",
	});
	response.end(
		JSON.stringify(
			model.refuses
				? { message: "no access" }
				: { choices: [{ message: { content: model.answer } }] },
		),
	);
});

const db = (text: string, values: unknown[] = []) =>
	neon(process.env.DATABASE_URL ?? "").query(text, values);

async function addVideo(source: "app" | "cli" = "app") {
	const { id } = await videos.createVideo({
		ownerId: owner,
		title: "Display 1",
		clientKey: newVideoId(),
		source,
	});
	const asset = newId();
	await db(
		"INSERT INTO assets (id, video_id, kind, status) VALUES ($1, $2, 'original', 'ready')",
		[asset, id],
	);
	await db("UPDATE videos SET current_asset_id = $1 WHERE id = $2", [
		asset,
		id,
	]);
	await db(
		"INSERT INTO transcripts (asset_id, status, text, ready_at) VALUES ($1, 'ready', 'The filter works now.', now() - interval '1 hour')",
		[asset],
	);
	return { id, asset };
}

const titleOf = async (id: string) => (await videos.getVideo(id))?.title;

before(async () => {
	if (skip) return;
	await new Promise<void>((resolve) => server.listen(0, resolve));
	process.env.ASSEMBLY_MODEL_ORIGIN = `http://localhost:${(server.address() as AddressInfo).port}`;
	titles = await import("../lib/titles.ts");
	videos = await import("../lib/videos.ts");
	await db("INSERT INTO users (id, email, name) VALUES ($1, $2, 'Test')", [
		owner,
		`${owner}@example.org`,
	]);
});

after(async () => {
	if (skip) return;
	server.close();
	await db("DELETE FROM videos WHERE owner_id = $1", [owner]);
	await db("DELETE FROM users WHERE id = $1", [owner]);
});

test("a transcript gives the video its title, once", { skip }, async () => {
	const { id, asset } = await addVideo();
	model.asked = 0;
	await titles.writeTitle(asset);
	await titles.writeTitle(asset);
	assert.equal(await titleOf(id), "Fixing the search filter");
	assert.equal(model.asked, 1);
	assert.ok(shared.refreshed.includes(`/${id}`));
});

test("a title from a person stays", { skip }, async () => {
	const renamed = await addVideo();
	await videos.renameVideo(renamed.id, "My title");
	const uploaded = await addVideo("cli");
	model.asked = 0;
	await titles.writeTitle(renamed.asset);
	await titles.writeTitle(uploaded.asset);
	assert.equal(await titleOf(renamed.id), "My title");
	assert.equal(await titleOf(uploaded.id), "Display 1");
	assert.equal(model.asked, 0);
});

test("a refused title is tried again later", { skip }, async () => {
	const { id, asset } = await addVideo();
	model.refuses = true;
	await assert.rejects(titles.writeTitle(asset), /no access/);
	model.refuses = false;
	assert.equal(await titleOf(id), "Display 1");
	assert.ok((await titles.untitledAssets()).includes(asset));
	await titles.writeTitle(asset);
	assert.equal(await titleOf(id), "Fixing the search filter");
	assert.ok(!(await titles.untitledAssets()).includes(asset));
});

test("too little said keeps the old title", { skip }, async () => {
	const { id, asset } = await addVideo();
	model.answer = "NONE";
	await titles.writeTitle(asset);
	model.answer = "Fixing the search filter";
	assert.equal(await titleOf(id), "Display 1");
	assert.ok(!(await titles.untitledAssets()).includes(asset));
});
