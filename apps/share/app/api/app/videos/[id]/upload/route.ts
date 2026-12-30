import { type VideoContext, withOwnVideo } from "@/lib/app-video";
import { problem, readJson } from "@/lib/http";
import { allowed } from "@/lib/rate-limit";
import { openUpload } from "@/lib/videos";

export const POST = (request: Request, context: VideoContext) =>
	withOwnVideo(request, context, async (video) => {
		if (video.state === "deleted") return problem(404, "not_found");
		if (video.state === "ready" || video.state === "processing") {
			return problem(409, "already_uploaded");
		}
		if (!(await allowed("upload", video.ownerId, 300, 3600))) {
			return problem(429, "too_many_requests");
		}
		const { restart } = await readJson(request);
		const { assetId: _, ...access } = await openUpload(video, restart === true);
		return Response.json(access);
	});
