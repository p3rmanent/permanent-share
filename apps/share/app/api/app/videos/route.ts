import { problem, readJson, withUser } from "@/lib/http";
import { cleanTitle, createVideo } from "@/lib/videos";

export const POST = (request: Request) =>
	withUser(request, async (user) => {
		const body = await readJson(request);
		const { clientKey, source } = body;
		if (typeof clientKey !== "string" || !/^[\w-]{8,128}$/.test(clientKey)) {
			return problem(400, "invalid_client_key");
		}
		const video = await createVideo({
			ownerId: user.id,
			title: cleanTitle(body.title) || "Untitled video",
			clientKey,
			source: source === "cli" ? "cli" : "app",
		});
		return Response.json(video);
	});
