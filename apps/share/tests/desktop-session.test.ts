import assert from "node:assert/strict";
import { test } from "node:test";
import {
	desktopCallback,
	parseDesktopRequest,
} from "../lib/desktop-session.ts";
import { isNewer, isRelease, signedLink } from "../lib/releases.ts";

const state = "abcdefghijklmnopqrstuvwxyz012345";

test("a malformed state or port is refused", () => {
	for (const query of [
		"state=x",
		`state=${state}&port=80`,
		`state=${state}&port=70000`,
		`state=${state}&port=4000.example.com`,
	]) {
		assert.equal(parseDesktopRequest(new URLSearchParams(query)), null);
	}
});

test("the token only ever goes to this Mac", () => {
	const request = parseDesktopRequest(
		new URLSearchParams(`state=${state}&port=51234`),
	);
	assert.ok(request);
	const url = new URL(desktopCallback(request, "token", "user"));
	assert.equal(url.origin, "http://127.0.0.1:51234");
	assert.equal(url.searchParams.get("state"), state);
	assert.match(
		desktopCallback({ port: null, state }, "token", "user"),
		/^permanent-share:\/\/signin\?/,
	);
});

test("only a higher version is an update", () => {
	assert.equal(isNewer("1.0.1", "1.0.0"), true);
	assert.equal(isNewer("1.10.0", "1.9.9"), true);
	assert.equal(isNewer("1.0.0", "1.0.0"), false);
	assert.equal(isNewer("0.9.0", "1.0.0"), false);
	assert.equal(isNewer("latest", "1.0.0"), false);
});

test("a release may only name plain files", () => {
	const release = {
		version: "1.0.1",
		archive: "App-1.0.1.app.tar.gz",
		dmg: "App-1.0.1.dmg",
		signature: "c2ln",
	};
	assert.equal(isRelease(release), true);
	assert.equal(isRelease({ ...release, dmg: "../secret" }), false);
	assert.equal(isRelease({ ...release, archive: "//example.com/a" }), false);
	assert.equal(isRelease({ ...release, version: "latest" }), false);
	assert.equal(isRelease(null), false);
});

test("a download link depends on the file, the time and the secret", () => {
	const link = (file: string, secret: string, expires: number) =>
		new URL(signedLink("https://example.com", secret, file, expires));
	const first = link("a.dmg", "one", 1000);
	assert.equal(first.pathname, "/a.dmg");
	assert.equal(first.searchParams.get("expires"), "1000");
	const signatures = [
		first,
		link("b.dmg", "one", 1000),
		link("a.dmg", "two", 1000),
		link("a.dmg", "one", 1001),
	].map((url) => url.searchParams.get("md5"));
	assert.equal(new Set(signatures).size, 4);
});
