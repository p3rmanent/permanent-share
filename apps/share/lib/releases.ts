import { createHash } from "node:crypto";

export type Release = {
	version: string;
	archive: string;
	dmg: string;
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

const fileName = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;

export function isRelease(value: unknown): value is Release {
	const release = value as Release | null;
	return Boolean(
		release &&
			parts(release.version) &&
			fileName.test(release.archive) &&
			fileName.test(release.dmg) &&
			typeof release.signature === "string",
	);
}

export function signedLink(
	base: string,
	secret: string,
	file: string,
	expires: number,
) {
	const url = new URL(`/${file}`, base);
	const md5 = createHash("md5")
		.update(`${expires}${url.pathname} ${secret}`)
		.digest("base64url");
	url.search = `md5=${md5}&expires=${expires}`;
	return url.href;
}
