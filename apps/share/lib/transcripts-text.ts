export type Word = { text: string; start: number; end: number };
export type Line = { start: number; end: number; text: string };

const LINE_WIDTH = 42;
const DENSE_LINE_WIDTH = 16;
const LONGEST_CUE_MS = 6_000;
const SHORTEST_CUE_MS = 1_000;
const LINGER_MS = 700;
const PAUSE_MS = 700;
const LONG_PAUSE_MS = 1_500;
const LINE_LENGTH = 220;

const SENTENCE_END = /[.!?…。！？]["'”’»)\]]*$/;
const CLAUSE_END = /[,;:–—，、；：]["'”’»)\]]*$/;
const ABBREVIATION =
	/^(?:\p{L}\.|(?:\p{L}\.)+|mr|mrs|ms|dr|prof|st|vs|etc|approx|nr|ca|bzw|usw|sig|dott|mme|sr|sra)\.?$/iu;
const JOINING_WORD =
	/^(?:and|but|or|so|because|which|that|when|where|if|then|und|aber|oder|weil|dass|wenn|e|ma|o|perché|che|quando|se|et|mais|ou|parce|que|quand|si|y|pero|porque|en|maar|of|omdat|dat|als)$/i;

const isDense = (language: string | null) =>
	/^(?:zh|ja|th)/.test(language ?? "");

const joinWords = (words: Word[], dense: boolean) =>
	words.map((word) => word.text).join(dense ? "" : " ");

const gapAfter = (words: Word[], index: number) =>
	(words[index + 1]?.start ?? 0) - (words[index]?.end ?? 0);

function endsSentence(words: Word[], index: number) {
	const text = words[index]?.text ?? "";
	if (!SENTENCE_END.test(text)) return false;
	const bare = text.replace(/^["'“‘«([]+/, "");
	return !(bare.endsWith(".") && ABBREVIATION.test(bare));
}

function groupWords(words: Word[], pauseMs: number) {
	const groups: Word[][] = [];
	let group: Word[] = [];
	words.forEach((word, index) => {
		group.push(word);
		if (
			index === words.length - 1 ||
			endsSentence(words, index) ||
			gapAfter(words, index) >= pauseMs
		) {
			groups.push(group);
			group = [];
		}
	});
	return groups;
}

function splitWords(
	words: Word[],
	fits: (words: Word[]) => boolean,
	dense: boolean,
): Word[][] {
	if (words.length < 2 || fits(words)) return [words];
	const total = joinWords(words, dense).length;
	let best = 0;
	let bestScore = Number.NEGATIVE_INFINITY;
	let length = 0;
	for (let index = 0; index < words.length - 1; index++) {
		const text = words[index]?.text ?? "";
		length += text.length + (dense ? 0 : 1);
		const score =
			-Math.abs(length / total - 0.5) +
			(CLAUSE_END.test(text) ? 0.3 : 0) +
			(JOINING_WORD.test(words[index + 1]?.text ?? "") ? 0.12 : 0) +
			Math.min(gapAfter(words, index), 600) / 2_000;
		if (score > bestScore) {
			bestScore = score;
			best = index;
		}
	}
	return [
		...splitWords(words.slice(0, best + 1), fits, dense),
		...splitWords(words.slice(best + 1), fits, dense),
	];
}

function wrap(words: Word[], dense: boolean): string | null {
	const width = dense ? DENSE_LINE_WIDTH : LINE_WIDTH;
	const whole = joinWords(words, dense);
	if (whole.length <= width) return whole;
	let best: string | null = null;
	let bestScore = Number.POSITIVE_INFINITY;
	for (let index = 1; index < words.length; index++) {
		const first = joinWords(words.slice(0, index), dense);
		const second = joinWords(words.slice(index), dense);
		if (first.length > width || second.length > width) continue;
		const score =
			Math.abs(first.length - second.length) -
			(CLAUSE_END.test(first) || SENTENCE_END.test(first) ? 12 : 0);
		if (score < bestScore) {
			bestScore = score;
			best = `${first}\n${second}`;
		}
	}
	return best;
}

export function transcriptLines(words: Word[], language: string | null) {
	const dense = isDense(language);
	return groupWords(words, LONG_PAUSE_MS)
		.flatMap((group) =>
			splitWords(
				group,
				(part) => joinWords(part, dense).length <= LINE_LENGTH,
				dense,
			),
		)
		.map(
			(group): Line => ({
				start: (group[0]?.start ?? 0) / 1000,
				end: (group.at(-1)?.end ?? 0) / 1000,
				text: joinWords(group, dense),
			}),
		);
}

const spanOf = (words: Word[]) =>
	(words.at(-1)?.end ?? 0) - (words[0]?.start ?? 0);

export function captionCues(words: Word[], language: string | null): Line[] {
	const dense = isDense(language);
	const fits = (part: Word[]) =>
		spanOf(part) <= LONGEST_CUE_MS && wrap(part, dense) !== null;
	const groups: Word[][] = [];
	for (const group of groupWords(words, PAUSE_MS).flatMap((part) =>
		splitWords(part, fits, dense),
	)) {
		const previous = groups.at(-1);
		const isShort = (part: Word[]) => spanOf(part) < SHORTEST_CUE_MS;
		if (
			previous &&
			(isShort(previous) || isShort(group)) &&
			(group[0]?.start ?? 0) - (previous.at(-1)?.end ?? 0) < PAUSE_MS &&
			fits([...previous, ...group])
		) {
			previous.push(...group);
		} else {
			groups.push([...group]);
		}
	}
	return groups.map((group, index) => {
		const start = group[0]?.start ?? 0;
		const spoken = group.at(-1)?.end ?? start;
		const next = groups[index + 1]?.[0]?.start ?? Number.POSITIVE_INFINITY;
		const wanted = Math.max(spoken + LINGER_MS, start + SHORTEST_CUE_MS);
		return {
			start: start / 1000,
			end: Math.max(Math.min(wanted, next), start + 1) / 1000,
			text: wrap(group, dense) ?? joinWords(group, dense),
		};
	});
}

function timestamp(seconds: number) {
	const ms = Math.round(seconds * 1000);
	const pad = (value: number, size = 2) => String(value).padStart(size, "0");
	return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

const escapeCue = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const toWebVtt = (cues: Line[]) =>
	`${[
		"WEBVTT",
		...cues.map(
			(cue) =>
				`${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${escapeCue(cue.text)}`,
		),
	].join("\n\n")}\n`;

export function keyTerms(terms: string[], limit = 800) {
	const kept: string[] = [];
	let count = 0;
	for (const term of terms) {
		const words = term.trim().split(/\s+/).filter(Boolean);
		if (words.length === 0 || words.length > 6) continue;
		if (count + words.length > limit) break;
		count += words.length;
		kept.push(words.join(" "));
	}
	return kept;
}
