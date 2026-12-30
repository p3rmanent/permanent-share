export const MAX_TRIM_SECONDS = 20 * 60 + 5;
export const MIN_TRIM_SECONDS = 1;

export type TrimProblem =
	| "not_ready"
	| "invalid_range"
	| "too_short"
	| "too_long"
	| "nothing_to_trim"
	| "already_trimming"
	| "no_source"
	| "timed_out"
	| "interrupted"
	| "failed";

const MESSAGES: Record<TrimProblem, string> = {
	not_ready: "This video is not ready yet. Try again when it plays.",
	invalid_range: "The start has to come before the end, inside the video.",
	too_short: "Keep at least one second.",
	too_long: "The part you keep can be at most 20 minutes long.",
	nothing_to_trim: "Move the start or the end first.",
	already_trimming: "This video is already being trimmed.",
	no_source: "The video file cannot be read right now. Try again later.",
	timed_out: "Cutting took too long. Try a shorter part.",
	interrupted: "Cutting stopped halfway. Try again.",
	failed: "Cutting did not work. Try again.",
};

export const trimMessage = (code: string | null) =>
	MESSAGES[(code ?? "failed") as TrimProblem] ?? MESSAGES.failed;

export function checkRange(
	start: unknown,
	end: unknown,
	duration: number,
): TrimProblem | { start: number; end: number } {
	if (
		typeof start !== "number" ||
		typeof end !== "number" ||
		!Number.isFinite(start) ||
		!Number.isFinite(end)
	) {
		return "invalid_range";
	}
	const from = Math.max(0, start);
	const to = Math.min(end, duration);
	if (start < 0 || end > duration + 1 || from >= to) return "invalid_range";
	if (from < 0.05 && to > duration - 0.05) return "nothing_to_trim";
	if (to - from < MIN_TRIM_SECONDS) return "too_short";
	if (to - from > MAX_TRIM_SECONDS) return "too_long";
	return { start: from, end: to };
}
