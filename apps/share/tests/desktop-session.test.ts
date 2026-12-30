import assert from "node:assert/strict";
import { test } from "node:test";
import {
	desktopCallback,
	parseDesktopRequest,
} from "../lib/desktop-session.ts";
import { isNewer } from "../lib/releases.ts";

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
