import assert from "node:assert/strict";
import { test } from "node:test";
import { duration, preciseTime } from "../lib/format.ts";
import { safeNext } from "../lib/next-path.ts";
import { sameOrigin } from "../lib/same-origin.ts";
import { checkRange } from "../lib/trim-rules.ts";

test("after sign-in you only ever land on this site", () => {
	for (const next of [
		null,
		"",
		"https://example.com",
		"//example.com",
		"/\\example.com",
		"/\t/example.com",
		"/\n/example.com",
		"/.//example.com",
		"/a/..//example.com",
		"javascript:alert(1)",
	]) {
		assert.equal(safeNext(next), "/library", String(next));
	}
	assert.equal(safeNext("/connect?state=a&port=1"), "/connect?state=a&port=1");
	assert.equal(safeNext("/settings"), "/settings");
});

test("only pages of this site may start a trim", () => {
	const ask = (headers: Record<string, string>) =>
		sameOrigin(new Request("http://internal/", { headers }));
	assert.equal(ask({ host: "a.is", origin: "https://a.is" }), true);
	assert.equal(ask({ host: "a.is", origin: "https://b.is" }), false);
	assert.equal(ask({ host: "a.is", origin: "null" }), false);
	assert.equal(ask({ host: "a.is" }), false);
	assert.equal(
		ask({ host: "x", "x-forwarded-host": "a.is", origin: "https://a.is" }),
		true,
	);
});

test("a trim keeps a sensible part of the video", () => {
	assert.deepEqual(checkRange(2, 8, 10), { start: 2, end: 8 });
	assert.deepEqual(checkRange(2, 10.4, 10), { start: 2, end: 10 });
	assert.equal(checkRange(0, 10, 10), "nothing_to_trim");
	assert.equal(checkRange(5, 5.4, 10), "too_short");
	assert.equal(checkRange(8, 2, 10), "invalid_range");
	assert.equal(checkRange(-1, 5, 10), "invalid_range");
	assert.equal(checkRange(1, 50, 10), "invalid_range");
	assert.equal(checkRange("1", 5, 10), "invalid_range");
	assert.equal(checkRange(Number.NaN, 5, 10), "invalid_range");
	assert.equal(checkRange(10, 3000, 3000), "too_long");
	assert.deepEqual(checkRange(10, 1210, 3000), { start: 10, end: 1210 });
});

test("times read well", () => {
	assert.equal(duration(59.6), "1:00");
	assert.equal(duration(3725), "1:02:05");
	assert.equal(preciseTime(59.96), "1:00.0");
	assert.equal(preciseTime(7.35), "0:07.4");
});
