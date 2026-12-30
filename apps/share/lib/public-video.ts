import type { Video, VideoState } from "@/lib/videos";

export type PublicVideo = {
	state: VideoState;
	title: string | null;
	hlsUrl: string | null;
	mp4Url: string | null;
	posterUrl: string | null;
	width: number | null;
	height: number | null;
	durationSeconds: number | null;
};

export function publicVideo(video: Video): PublicVideo {
	const asset = video.state === "ready" ? video.asset : null;
	return {
		state: video.state,
		title: video.state === "deleted" ? null : video.title,
		hlsUrl: asset?.hlsUrl ?? null,
		mp4Url: asset?.mp4Url ?? null,
		posterUrl: asset?.posterUrl ?? null,
		width: asset?.width ?? null,
		height: asset?.height ?? null,
		durationSeconds: asset?.durationSeconds ?? null,
	};
}
