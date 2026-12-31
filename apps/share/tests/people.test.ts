import "./server-modules.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { neon } from "@neondatabase/serverless";
import { newId, newVideoId } from "../lib/ids.ts";

const skip =
	!process.env.SITE_TEST ||
	!process.env.SITE_URL?.startsWith("http://localhost:");

const one = newId();
const two = newId();
const folder = newId();
let auth: typeof import("../lib/auth.ts");
let library: typeof import("../lib/library.ts");
let people: typeof import("../lib/people.ts");

const db = (text: string, values: unknown[] = []) =>
	neon(process.env.DATABASE_URL ?? "").query(text, values);

const person = (id: string, name: string, picture = "a") => ({
	sub: `sub-${id}`,
	email: `${id}@example.org`,
	name,
	pictureUrl: `https://example.org/${picture}.png`,
});

const addVideo = (owner: string, title: string, inFolder = false) =>
	db(
		"INSERT INTO videos (id, owner_id, title, folder_id) VALUES ($1, $2, $3, $4)",
		[newVideoId(), owner, title, inFolder ? folder : null],
	);

before(async () => {
	if (skip) return;
	auth = await import("../lib/auth.ts");
	library = await import("../lib/library.ts");
	people = await import("../lib/people.ts");
	for (const id of [one, two]) {
		await db("INSERT INTO users (id, email, name) VALUES ($1, $2, 'First')", [
			id,
			`${id}@example.org`,
		]);
	}
	await db("INSERT INTO folders (id, name) VALUES ($1, $1)", [folder]);
});

after(async () => {
	if (skip) return;
	await db("DELETE FROM videos WHERE owner_id = ANY($1)", [[one, two]]);
	await db("DELETE FROM users WHERE id = ANY($1)", [[one, two]]);
	await db("DELETE FROM folders WHERE id = $1", [folder]);
});

test("Google renames people until they choose a name", { skip }, async () => {
	await auth.userForGoogle(person(one, "From Google"));
	assert.equal((await people.getPerson(one))?.name, "From Google");
	await auth.userForGoogle(person(one, "New at Google"));
	assert.equal((await people.getPerson(one))?.name, "New at Google");
	await people.renamePerson(one, "Chosen");
	await auth.userForGoogle(person(one, "From Google", "b"));
	assert.deepEqual(await people.getPerson(one), {
		id: one,
		email: `${one}@example.org`,
		name: "Chosen",
		pictureUrl: "https://example.org/b.png",
	});
});

test("a chosen name survives the first Google sign-in", { skip }, async () => {
	await people.renamePerson(two, "Chosen");
	await auth.userForGoogle(person(two, "From Google"));
	assert.equal((await people.getPerson(two))?.name, "Chosen");
});

test("a person's list has only their own videos", { skip }, async () => {
	await addVideo(one, "Budget one", true);
	await addVideo(one, "Other one");
	await addVideo(two, "Budget two", true);
	const titles = async (ownerId: string, query = "", folderId?: string) =>
		(
			await library.listVideos({
				ownerId,
				query,
				folderId: folderId ?? null,
				page: 1,
			})
		).videos
			.map(({ title }) => title)
			.sort();
	assert.deepEqual(await titles(one), ["Budget one", "Other one"]);
	assert.deepEqual(await titles(one, "budget"), ["Budget one"]);
	assert.deepEqual(await titles(one, "", folder), ["Budget one"]);
	assert.deepEqual(await titles(two), ["Budget two"]);
	const count = async (ownerId: string | null) =>
		(await library.listFolders(ownerId)).find(({ id }) => id === folder)
			?.videos;
	assert.equal(await count(one), 1);
	assert.equal(await count(null), 2);
});
