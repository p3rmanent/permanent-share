import { currentUser } from "@/lib/auth";
import { parseDesktopRequest } from "@/lib/desktop-session";
import { problem } from "@/lib/http";

export async function GET(request: Request) {
	const url = new URL(request.url);
	const desktop = parseDesktopRequest(url.searchParams);
	if (!desktop) return problem(400, "invalid_request");
	const query = new URLSearchParams({ state: desktop.state });
	if (desktop.port) query.set("port", String(desktop.port));
	const connect = `/connect?${query}`;
	const location = (await currentUser())
		? connect
		: `/login?next=${encodeURIComponent(connect)}`;
	return new Response(null, { status: 302, headers: { Location: location } });
}
