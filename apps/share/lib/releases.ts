export type Release = {
	version: string;
	url: string;
	signature: string;
	notes?: string;
};

const parts = (version: string) =>
	/^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number) ?? null;

export function isNewer(candidate: string, current: string) {
	const a = parts(candidate);
	const b = parts(current);
	if (!a || !b) return false;
	for (const [index, value] of a.entries()) {
		const other = b[index] ?? 0;
		if (value !== other) return value > other;
	}
	return false;
}
