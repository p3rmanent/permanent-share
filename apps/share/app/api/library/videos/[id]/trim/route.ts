import { after } from "next/server";
import type { VideoContext } from "@/lib/app-video";
import { currentUser } from "@/lib/auth";
import { stopStuckTrims } from "@/lib/care";
import { problem, readJson } from "@/lib/http";
import { isVideoId } from "@/lib/ids";
import { allowed } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/same-origin";
import { latestTrim, openTrim, runTrim } from "@/lib/trim";
import { trimMessage } from "@/lib/trim-rules";
import { getVideo, syncAsset } from "@/lib/videos";

export const maxDuration = 1800;

const WORK_MS = 1_700_000;

async function load(context: VideoContext) {
	const { id } = await context.params;
	const video = isVideoId(id) ? await getVideo(id) : null;
	return video?.state === "deleted" ? null : video;
}

async function describe(videoId: string) {
	const trim = await latestTrim(videoId);
	return Response.json(
		trim && {
			status: trim.status,
			progress: trim.progress,
			error: trim.status === "failed" ? trimMessage(trim.error) : null,
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
}

export async function GET(_request: Request, context: VideoContext) {
	if (!(await currentUser())) return problem(401, "signed_out");
	const video = await load(context);
	if (!video) return problem(404, "not_found");
	await stopStuckTrims();
	const trim = await latestTrim(video.id);
	if (trim?.status === "processing") {
		await syncAsset(trim.assetId).catch((error) =>
			console.error(`Checking trim ${trim.assetId} failed: ${error}`),
		);
	}
	return describe(video.id);
}

export async function POST(request: Request, context: VideoContext) {
	if (!sameOrigin(request)) return problem(403, "wrong_origin");
	const user = await currentUser();
	if (!user) return problem(401, "You are signed out. Reload the page.");
	const video = await load(context);
	if (!video) return problem(404, "This video is gone.");
	if (!(await allowed("trim", user.id, 30, 3600))) {
		return problem(429, "Too many trims in the last hour. Try again later.");
	}
	const { start, end } = await readJson(request);
	await stopStuckTrims();
	const job = await openTrim(video, start, end);
	if (typeof job === "string") return problem(409, trimMessage(job));
	after(() => runTrim(job, WORK_MS));
	return describe(video.id);
}
