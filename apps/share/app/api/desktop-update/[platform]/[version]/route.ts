import { requestUser } from "@/lib/auth";
import { downloadLink, latestRelease } from "@/lib/latest-release";
import { isNewer } from "@/lib/releases";

export async function GET(
	request: Request,
	context: { params: Promise<{ platform: string; version: string }> },
) {
	if (!(await requestUser(request))) {
		return Response.json({ error: "Sign in first" }, { status: 401 });
	}
	const { platform, version } = await context.params;
	if (platform !== "darwin-aarch64") return new Response(null, { status: 204 });
	const release = await latestRelease();
	const url = release && downloadLink(release.archive);
	if (!release || !url || !isNewer(release.version, version)) {
		return new Response(null, { status: 204 });
	}
	const { signature, notes } = release;
	return Response.json(
		{ version: release.version, url, signature, notes },
		{ headers: { "Cache-Control": "private, no-store" } },
	);
}
