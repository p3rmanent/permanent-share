import {
	describeVideo,
	syncLater,
	type VideoContext,
	withOwnVideo,
} from "@/lib/app-video";
import { problem, readJson } from "@/lib/http";
import { cleanTitle, deleteVideo, renameVideo } from "@/lib/videos";

export const GET = (request: Request, context: VideoContext) =>
	withOwnVideo(request, context, async (video) => {
		syncLater(video);
		return describeVideo(video);
	});

export const PATCH = (request: Request, context: VideoContext) =>
	withOwnVideo(request, context, async (video) => {
		const title = cleanTitle((await readJson(request)).title);
		if (!title) return problem(400, "invalid_title");
		await renameVideo(video.id, title);
		return describeVideo({ ...video, title });
	});

export const DELETE = (request: Request, context: VideoContext) =>
	withOwnVideo(request, context, async (video) => {
		await deleteVideo(video.id);
		return new Response(null, { status: 204 });
	});
