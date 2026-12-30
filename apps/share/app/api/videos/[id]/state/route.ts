import { syncLater, type VideoContext } from "@/lib/app-video";
import { problem } from "@/lib/http";
import { isVideoId } from "@/lib/ids";
import { publicVideo } from "@/lib/public-video";
import { allowedHere, callerAddress } from "@/lib/rate-limit";
import { getVideo } from "@/lib/videos";

export async function GET(request: Request, context: VideoContext) {
	if (!allowedHere("state", callerAddress(request.headers), 300, 60)) {
		return problem(429, "too_many_requests");
	}
	const { id } = await context.params;
	const video = isVideoId(id) ? await getVideo(id) : null;
	if (!video) return problem(404, "not_found");
	syncLater(video);
	return Response.json(publicVideo(video), {
		headers: { "Cache-Control": "no-store" },
	});
}
