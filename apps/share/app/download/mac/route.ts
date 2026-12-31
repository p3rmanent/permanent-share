import { NextResponse } from "next/server";
import { downloadLink, latestRelease } from "@/lib/latest-release";
import { pageUser } from "@/lib/page-user";

export async function GET() {
	await pageUser("/download");
	const release = await latestRelease();
	const link = release && downloadLink(release.dmg);
	if (!link) {
		return new Response("The download is not available right now.", {
			status: 503,
		});
	}
	return NextResponse.redirect(link, {
		status: 302,
		headers: { "Cache-Control": "private, no-store" },
	});
}
