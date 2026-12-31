import { currentUser } from "@/lib/auth";

export async function GET() {
	return Response.json(
		{ signedIn: Boolean(await currentUser()) },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
