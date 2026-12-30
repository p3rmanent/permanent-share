import assert from "node:assert/strict";
import { test } from "node:test";
import { lineAt } from "../lib/transcript-view.ts";

const lines = [
	{ start: 1, end: 3, text: "One" },
	{ start: 3, end: 6, text: "Two" },
	{ start: 9, end: 12, text: "Three" },
];

test("no line before the first one starts", () => {
	assert.equal(lineAt(lines, 0), -1);
	assert.equal(lineAt([], 5), -1);
});

test("a line stays current until the next one starts", () => {
	assert.equal(lineAt(lines, 1), 0);
	assert.equal(lineAt(lines, 3), 1);
	assert.equal(lineAt(lines, 8), 1);
	assert.equal(lineAt(lines, 99), 2);
});
