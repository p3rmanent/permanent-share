import {
	describeVideo,
	syncLater,
	type VideoContext,
	withOwnVideo,
} from "@/lib/app-video";
import { problem, readJson } from "@/lib/http";
import { getVideo, markUploaded } from "@/lib/videos";

const positive = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: undefined;

export const POST = (request: Request, context: VideoContext) =>
	withOwnVideo(request, context, async ({ id }) => {
		const body = await readJson(request);
		const width = positive(body.width);
		const height = positive(body.height);
		await markUploaded(id, {
			durationSeconds: positive(body.durationSeconds),
			width: width && Math.round(width),
			height: height && Math.round(height),
		});
		const video = await getVideo(id);
		if (!video) return problem(404, "not_found");
		syncLater(video);
		return describeVideo(video);
	});
