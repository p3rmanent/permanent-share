import { syncLater, type VideoContext } from "@/lib/app-video";
import { problem } from "@/lib/http";
import { isVideoId } from "@/lib/ids";
import { publicVideo } from "@/lib/public-video";
import { getVideo } from "@/lib/videos";

export async function GET(_request: Request, context: VideoContext) {
	const { id } = await context.params;
	const video = isVideoId(id) ? await getVideo(id) : null;
	if (!video) return problem(404, "not_found");
	syncLater(video);
	return Response.json(publicVideo(video), {
		headers: { "Cache-Control": "no-store" },
	});
}
