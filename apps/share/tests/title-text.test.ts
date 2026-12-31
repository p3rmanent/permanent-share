import assert from "node:assert/strict";
import { test } from "node:test";
import { tidyTitle } from "../lib/title-text.ts";

test("a title loses quotation marks and the final full stop", () => {
	assert.equal(
		tidyTitle(' "Fixing the search filter." '),
		"Fixing the search filter",
	);
	assert.equal(tidyTitle("„Rechnungen freigeben“"), "Rechnungen freigeben");
	assert.equal(tidyTitle("Is the export ready?"), "Is the export ready?");
});

test("an answer that is not a title is dropped", () => {
	for (const answer of [
		"NONE",
		"",
		'""',
		null,
		undefined,
		"One\nTwo",
		"a".repeat(101),
	]) {
		assert.equal(tidyTitle(answer), null);
	}
});
