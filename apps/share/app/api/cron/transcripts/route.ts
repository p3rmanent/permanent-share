import { createHash, timingSafeEqual } from "node:crypto";
import { sweepTranscripts } from "@/lib/transcripts";

export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
	const secret = process.env.CRON_SECRET;
	const given = request.headers.get("authorization") ?? "";
	if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
		return new Response(null, { status: 401 });
	}
	return Response.json(await sweepTranscripts());
}
