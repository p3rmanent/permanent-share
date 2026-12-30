import { brand } from "@/lib/brand";
import { isNewer, type Release } from "@/lib/releases";

export async function GET(
	_request: Request,
	context: { params: Promise<{ platform: string; version: string }> },
) {
	const { platform, version } = await context.params;
	if (platform !== "darwin-aarch64") return new Response(null, { status: 204 });
	const response = await fetch(
		`${brand.source}/releases/latest/download/update.json`,
		{ next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) },
	).catch(() => null);
	if (!response?.ok) return new Response(null, { status: 204 });
	const release = (await response.json()) as Release;
	if (
		!isNewer(release.version, version) ||
		!release.url.startsWith(`${brand.source}/releases/download/`)
	) {
		return new Response(null, { status: 204 });
	}
	return Response.json(release);
}
