import "server-only";
import { isRelease, signedLink } from "@/lib/releases";

const LINK_SECONDS = 600;

export function downloadLink(file: string) {
	const base = process.env.DOWNLOADS_URL;
	const secret = process.env.DOWNLOADS_SECRET;
	if (!base || !secret) return null;
	const expires = Math.floor(Date.now() / 1000) + LINK_SECONDS;
	return signedLink(base, secret, file, expires);
}

export async function latestRelease() {
	const link = downloadLink("update.json");
	if (!link) return null;
	try {
		const response = await fetch(link, {
			cache: "no-store",
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) return null;
		const release: unknown = await response.json();
		return isRelease(release) ? release : null;
	} catch {
		return null;
	}
}
