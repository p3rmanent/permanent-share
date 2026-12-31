import { currentUser } from "@/lib/auth";
import type { Viewer } from "@/lib/viewer";

export async function GET() {
	const user = await currentUser();
	const viewer: Viewer = user
		? {
				signedIn: true,
				name: user.name,
				email: user.email,
				pictureUrl: user.pictureUrl,
			}
		: { signedIn: false };
	return Response.json(viewer, { headers: { "Cache-Control": "no-store" } });
}
