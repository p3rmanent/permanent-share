import "server-only";
import { after } from "next/server";
import type { VideoContext } from "@/lib/app-video";
import { isVideoId } from "@/lib/ids";
import {
	catchUpTranscript,
	getTranscript,
	startTranscript,
} from "@/lib/transcripts";
import { getVideo } from "@/lib/videos";

export async function publicTranscript(context: VideoContext) {
	const { id } = await context.params;
	const video = isVideoId(id) ? await getVideo(id) : null;
	if (!video || video.state === "deleted") return null;
	const { asset } = video;
	if (video.state !== "ready" || !asset) return { transcript: null };
	const transcript = await getTranscript(asset.id);
	if (
		!transcript ||
		transcript.status === "queued" ||
		transcript.status === "processing"
	) {
		after(() =>
			(transcript ? catchUpTranscript : startTranscript)(asset.id).catch(
				(error) => console.error(`Transcript for ${asset.id}: ${error}`),
			),
		);
	}
	return { transcript };
}
