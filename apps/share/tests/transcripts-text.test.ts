import assert from "node:assert/strict";
import { test } from "node:test";
import {
	captionCues,
	keyTerms,
	toWebVtt,
	transcriptLines,
	type Word,
} from "../lib/transcripts-text.ts";

function speak(text: string, pauses: Record<number, number> = {}): Word[] {
	let clock = 0;
	return text.split(" ").map((word, index) => {
		const start = clock + (pauses[index] ?? 0);
		clock = start + 80 + word.length * 50;
		return { text: word, start, end: clock };
	});
}

const LONG =
	"Yesterday we moved the Screen components into the new library, and the buttons finally look right because Dr. Smith checked version 3.5 on a phone. Thank you for watching. Studio still opens the old settings page, so I will fix that before Thursday.";

test("captions have at most two short lines and never overlap", () => {
	const cues = captionCues(speak(LONG), "en");
	cues.forEach((cue, index) => {
		const lines = cue.text.split("\n");
		assert.ok(lines.length <= 2, cue.text);
		for (const line of lines) assert.ok(line.length <= 42, line);
		assert.ok(cue.end > cue.start);
		assert.ok(cue.end <= (cues[index + 1]?.start ?? Number.POSITIVE_INFINITY));
	});
	assert.equal(cues.map((cue) => cue.text.replace("\n", " ")).join(" "), LONG);
});

test("a caption starts with a new sentence and after a pause", () => {
	const cues = captionCues(speak(LONG), "en");
	assert.ok(cues.some((cue) => cue.text.startsWith("Studio still")));
	const paused = captionCues(
		speak("this is the menu and here comes the price list", { 4: 1200 }),
		"en",
	);
	assert.deepEqual(
		paused.map((cue) => cue.text),
		["this is the menu", "and here comes the price list"],
	);
});

test("a one-word sentence joins its neighbour instead of flashing by", () => {
	const cues = captionCues(speak("Yes. That is the new menu."), "en");
	assert.deepEqual(
		cues.map((cue) => cue.text),
		["Yes. That is the new menu."],
	);
});

test("transcript lines are sentences, and titles do not end one", () => {
	assert.deepEqual(
		transcriptLines(speak(LONG), "en").map((line) => line.text),
		[
			LONG.slice(0, LONG.indexOf(" Thank")),
			"Thank you for watching.",
			LONG.slice(LONG.indexOf("Studio")),
		],
	);
});

test("speech without punctuation is still split", () => {
	const words = speak(Array.from({ length: 300 }, () => "word").join(" "));
	const lines = transcriptLines(words, "en");
	assert.ok(lines.length > 5);
	for (const line of lines) assert.ok(line.text.length <= 220);
});

test("a single very long word does not loop or disappear", () => {
	const text = "x".repeat(90);
	assert.equal(
		captionCues([{ text, start: 0, end: 9_000 }], "en")[0]?.text,
		text,
	);
});

test("WebVTT is well formed and escapes markup", () => {
	assert.equal(
		toWebVtt([{ start: 3661.5, end: 3662.25, text: "a <b> & c --> d" }]),
		"WEBVTT\n\n01:01:01.500 --> 01:01:02.250\na &lt;b&gt; &amp; c --&gt; d\n",
	);
});

test("the word list respects the provider's limits", () => {
	assert.deepEqual(
		keyTerms(["  Permanent ", "", "one two three four five six seven"]),
		["Permanent"],
	);
	assert.equal(keyTerms(["a b", "c d", "e f"], 4).length, 2);
});
