import { timingSafeEqual } from "node:crypto";
import { takeCare } from "@/lib/care";
import { hashToken } from "@/lib/ids";

export const maxDuration = 300;

export async function GET(request: Request) {
	const secret = process.env.CRON_SECRET;
	const given = request.headers.get("authorization") ?? "";
	if (
		!secret ||
		!timingSafeEqual(
			Buffer.from(hashToken(given)),
			Buffer.from(hashToken(`Bearer ${secret}`)),
		)
	) {
		return new Response(null, { status: 401 });
	}
	const report = await takeCare();
	console.log(`Care: ${JSON.stringify(report)}`);
	return Response.json(report);
}
