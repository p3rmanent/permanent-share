import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { neon } from "@neondatabase/serverless";
import { hashToken, newId, newVideoId } from "../lib/ids.ts";
import { startFakeGoogle } from "./fake-google.ts";

// Runs against a local site and its development database:
// SITE_TEST=1 node --env-file=.env.local --test --experimental-strip-types tests/site.test.ts
const site = process.env.SITE_URL ?? "";
const skip = !process.env.SITE_TEST || !site.startsWith("http://localhost:");
const sql = skip ? null : neon(process.env.DATABASE_URL ?? "");
const db = (text: string, values: unknown[] = []) => {
	assert.ok(sql);
	return sql.query(text, values);
};
const EMAIL = "test-google@example.org";
let google: Awaited<ReturnType<typeof startFakeGoogle>> | null = null;

const forget = () =>
	db("DELETE FROM users WHERE email LIKE 'test-google%@example.org'");

before(async () => {
	if (skip) return;
	google = await startFakeGoogle(
		Number(new URL(process.env.GOOGLE_FAKE_ISSUER ?? "").port),
	);
	await forget();
	await db("DELETE FROM rate_limits");
});

after(async () => {
	if (skip) return;
	google?.close();
	await forget();
});

const go = (path: string, headers: Record<string, string> = {}, init = {}) =>
	fetch(new URL(path, site), { redirect: "manual", headers, ...init });

const cookieFrom = (response: Response, name: string) =>
	response.headers
		.getSetCookie()
		.find((cookie) => cookie.startsWith(`${name}=`) && !/=;/.test(cookie))
		?.split(";")[0] ?? "";

async function begin(person: string, next = "/library") {
	const start = await go(`/api/auth/google?next=${encodeURIComponent(next)}`);
	const page = await fetch(start.headers.get("location") ?? "");
	const link = [...(await page.text()).matchAll(/href="([^"]+)">(\w+)</g)].find(
		(match) => match[2] === person,
	)?.[1];
	return {
		cookie: cookieFrom(start, "ps_google"),
		callback: (link ?? "").replaceAll("&amp;", "&"),
	};
}

async function signIn(person: string, next?: string) {
	const { cookie, callback } = await begin(person, next);
	const response = await go(callback, { cookie });
	return {
		location: response.headers.get("location"),
		session: cookieFrom(response, "ps_session"),
		cookie,
		callback,
	};
}

test("Google sign-in", { skip }, async (t) => {
	await t.test("creates a person and returns to the page", async () => {
		const { location, session } = await signIn("good", "/settings");
		assert.equal(location, "/settings");
		const page = await go("/settings", { cookie: session });
		assert.equal(page.status, 200);
		assert.ok((await page.text()).includes(EMAIL));
	});

	await t.test("a replayed answer is refused", async () => {
		const { cookie, callback } = await signIn("good");
		const again = await go(callback, { cookie });
		assert.equal(again.headers.get("location"), "/login?error=expired");
		assert.equal(cookieFrom(again, "ps_session"), "");
	});

	await t.test(
		"an answer without this browser's state is refused",
		async () => {
			const mine = await begin("good");
			const other = await begin("good");
			for (const cookie of ["", other.cookie]) {
				const answer = await go(mine.callback, { cookie });
				assert.equal(answer.headers.get("location"), "/login?error=expired");
			}
		},
	);

	await t.test("other accounts are refused and not stored", async () => {
		const [before] = await db("SELECT count(*) FROM users");
		for (const [person, error] of [
			["otherDomain", "other_domain"],
			["lookAlike", "other_domain"],
			["unicode", "other_domain"],
			["privateAccount", "other_domain"],
			["unverified", "unverified"],
			["otherAudience", "refused"],
			["otherKey", "refused"],
		] as const) {
			const { location, session } = await signIn(person);
			assert.equal(location, `/login?error=${error}`, person);
			assert.equal(session, "", person);
		}
		assert.deepEqual((await db("SELECT count(*) FROM users"))[0], before);
	});

	await t.test("links to the person who already has the address", async () => {
		await forget();
		const id = newId();
		await db("INSERT INTO users (id, email, name) VALUES ($1, $2, 'Earlier')", [
			id,
			EMAIL,
		]);
		await signIn("good");
		const rows = await db("SELECT id, google_sub FROM users WHERE email = $1", [
			EMAIL,
		]);
		assert.deepEqual(rows, [{ id, google_sub: "fake-good" }]);
	});

	await t.test("a second Google account can't take the address", async () => {
		await db("UPDATE users SET google_sub = 'someone' WHERE email = $1", [
			EMAIL,
		]);
		const { location } = await signIn("good");
		assert.equal(location, "/login?error=other_account");
		await db("UPDATE users SET google_sub = 'fake-good' WHERE email = $1", [
			EMAIL,
		]);
	});

	await t.test("blocking ends every session, unblocking restores", async () => {
		const { session } = await signIn("good");
		const [user] = await db("SELECT id FROM users WHERE email = $1", [EMAIL]);
		const tokens = ["app", "key"].map((kind) => ({
			kind,
			token: randomBytes(32).toString("base64url"),
		}));
		for (const { kind, token } of tokens) {
			await db(
				"INSERT INTO sessions (id, user_id, kind, token_hash) VALUES ($1, $2, $3, $4)",
				[newId(), user?.id, kind, hashToken(token)],
			);
		}
		const statuses = () =>
			Promise.all([
				go("/settings", { cookie: session }).then(({ status }) => status),
				...tokens.map(({ token }) =>
					go("/api/app/me", { authorization: `Bearer ${token}` }).then(
						({ status }) => status,
					),
				),
			]);
		assert.deepEqual(await statuses(), [200, 200, 200]);
		execFileSync("node", ["scripts/person.mjs", "block", EMAIL]);
		assert.deepEqual(await statuses(), [307, 401, 401]);
		assert.equal((await signIn("good")).location, "/login?error=blocked");
		execFileSync("node", ["scripts/person.mjs", "unblock", EMAIL]);
		assert.deepEqual(await statuses(), [307, 401, 401]);
		assert.equal((await signIn("good")).location, "/library");
	});
});

test("private routes refuse strangers", { skip }, async () => {
	const video = newVideoId();
	const trim = `/api/library/videos/${video}/trim`;
	const { session } = await signIn("good");
	const post = (headers: Record<string, string>) =>
		go(trim, headers, { method: "POST", body: "{}" });
	assert.equal((await go("/api/cron/care")).status, 401);
	assert.equal(
		(await go("/api/cron/care", { authorization: "Bearer " })).status,
		401,
	);
	assert.equal((await go(trim)).status, 401);
	assert.equal((await post({ origin: site })).status, 401);
	assert.equal((await post({ cookie: session })).status, 403);
	assert.equal(
		(await post({ cookie: session, origin: "https://example.com" })).status,
		403,
	);
	assert.equal((await post({ cookie: session, origin: site })).status, 404);
	assert.equal((await go("/api/app/me", { cookie: session })).status, 401);
});

test("the app API only reaches a person's own videos", { skip }, async () => {
	const { session } = await signIn("good");
	assert.ok(session);
	const [user] = await db("SELECT id FROM users WHERE email = $1", [EMAIL]);
	const other = newId();
	await db(
		"INSERT INTO users (id, email, name) VALUES ($1, 'test-google-two@example.org', 'Two')",
		[other],
	);
	const token = randomBytes(32).toString("base64url");
	await db(
		"INSERT INTO sessions (id, user_id, kind, token_hash) VALUES ($1, $2, 'app', $3)",
		[newId(), user?.id, hashToken(token)],
	);
	const video = newVideoId();
	await db(
		"INSERT INTO videos (id, owner_id, title) VALUES ($1, $2, 'Theirs')",
		[video, other],
	);
	const authorization = `Bearer ${token}`;
	for (const method of ["GET", "PATCH", "DELETE"]) {
		const answer = await go(
			`/api/app/videos/${video}`,
			{ authorization },
			{ method, body: method === "PATCH" ? '{"title":"Mine"}' : undefined },
		);
		assert.equal(answer.status, 404, method);
	}
	await db("DELETE FROM videos WHERE id = $1", [video]);
});

test("profiles and account details need sign-in", { skip }, async () => {
	const { session } = await signIn("good");
	const [user] = await db("SELECT id, name FROM users WHERE email = $1", [
		EMAIL,
	]);
	const other = newId();
	const theirs = "test-google-three@example.org";
	await db("INSERT INTO users (id, email, name) VALUES ($1, $2, 'Three')", [
		other,
		theirs,
	]);
	const videos = [
		{ id: newVideoId(), owner: user?.id, title: "Recorded by me" },
		{ id: newVideoId(), owner: other, title: "Recorded by Three" },
	];
	for (const { id, owner, title } of videos) {
		await db("INSERT INTO videos (id, owner_id, title) VALUES ($1, $2, $3)", [
			id,
			owner,
			title,
		]);
	}

	const stranger = await go("/api/me");
	assert.deepEqual(await stranger.json(), { signedIn: false });
	const me = await go("/api/me", { cookie: session });
	assert.equal(me.headers.get("cache-control"), "no-store");
	assert.deepEqual(await me.json(), {
		signedIn: true,
		name: user?.name,
		email: EMAIL,
		pictureUrl: null,
	});

	for (const id of ["me", other, "nobody"]) {
		const answer = await go(`/people/${id}`);
		assert.equal(answer.status, 307, id);
		assert.equal(
			answer.headers.get("location"),
			`/login?next=${encodeURIComponent(`/people/${id}`)}`,
		);
		const body = await answer.text();
		assert.ok(!body.includes("Three") && !body.includes("example.org"), id);
	}
	const watch = await (await go(`/${videos[1]?.id}`)).text();
	assert.ok(watch.includes("Three"));
	assert.ok(!watch.includes(theirs) && !watch.includes(other));

	const mine = await (await go("/people/me", { cookie: session })).text();
	assert.ok(mine.includes("Recorded by me") && mine.includes(EMAIL));
	assert.ok(!mine.includes("Recorded by Three"));
	const profile = await go(`/people/${other}`, { cookie: session });
	const page = await profile.text();
	assert.ok(page.includes("Recorded by Three") && page.includes(theirs));
	assert.ok(!page.includes("Recorded by me") && !page.includes("Edit name"));
	assert.equal((await go("/people/nobody", { cookie: session })).status, 404);
	await db("DELETE FROM videos WHERE id = ANY($1)", [
		videos.map(({ id }) => id),
	]);
});

test("webhooks need a valid signature and may repeat", { skip }, async () => {
	const id = `evt_test_${newId()}`;
	const body = JSON.stringify({
		id,
		type: "video.ready",
		createdAt: new Date().toISOString(),
		data: { id: "unknown-video" },
	});
	const time = Math.floor(Date.now() / 1000);
	const sign = (at: number, secret = process.env.CAP_WEBHOOK_SECRET ?? "") =>
		`t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;
	const send = async (signature: string, text = body) =>
		(
			await go(
				"/api/webhooks/cap",
				{ "cap-signature": signature },
				{ method: "POST", body: text },
			)
		).status;
	assert.equal(await send(sign(time, "wrong")), 400);
	assert.equal(await send(sign(time - 4000)), 400);
	assert.equal(await send(sign(time), body.replace("ready", "other")), 400);
	assert.equal(await send(sign(time)), 200);
	assert.equal(await send(sign(time)), 200);
});
