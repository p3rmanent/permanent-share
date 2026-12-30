export type TranscriptLine = { start: number; end: number; text: string };

export type TranscriptView = {
	status: "none" | "working" | "ready" | "empty" | "failed";
	language: string | null;
	lines: TranscriptLine[];
};

export function lineAt(lines: TranscriptLine[], seconds: number) {
	let low = 0;
	let high = lines.length - 1;
	let found = -1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		if ((lines[middle]?.start ?? 0) <= seconds + 0.05) {
			found = middle;
			low = middle + 1;
		} else high = middle - 1;
	}
	return found;
}
