import "server-only";
import { after } from "next/server";
import type { User } from "@/lib/auth";
import { problem, withUser } from "@/lib/http";
import { isVideoId } from "@/lib/ids";
import { getVideo, syncAsset, type Video } from "@/lib/videos";

export type VideoContext = { params: Promise<{ id: string }> };

export const withOwnVideo = (
	request: Request,
	context: VideoContext,
	handle: (video: Video, user: User) => Promise<Response>,
) =>
	withUser(request, async (user) => {
		const { id } = await context.params;
		const video = isVideoId(id) ? await getVideo(id) : null;
		if (!video || video.ownerId !== user.id) return problem(404, "not_found");
		return handle(video, user);
	});

export function syncLater(video: Video) {
	const { asset } = video;
	if (asset && (video.state === "waiting" || video.state === "processing")) {
		after(() =>
			syncAsset(asset.id).catch((error) =>
				console.error(`Checking asset ${asset.id} failed: ${error}`),
			),
		);
	}
}

export function describeVideo({ id, url, title, state, error }: Video) {
	return Response.json({ id, url, title, state, error });
}
