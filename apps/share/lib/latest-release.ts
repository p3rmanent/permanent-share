import "server-only";
import { brand } from "@/lib/brand";
import type { Release } from "@/lib/releases";

export async function latestDownload() {
	const page = `${brand.source}/releases/latest`;
	try {
		const response = await fetch(`${page}/download/update.json`, {
			next: { revalidate: 300 },
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) return { href: page, version: null };
		const { version } = (await response.json()) as Release;
		if (!/^\d+\.\d+\.\d+$/.test(version)) return { href: page, version: null };
		return {
			href: `${brand.source}/releases/download/v${version}/Permanent-Share-${version}.dmg`,
			version,
		};
	} catch {
		return { href: page, version: null };
	}
}
