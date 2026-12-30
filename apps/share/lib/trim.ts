import "server-only";
import ffmpegPath from "ffmpeg-static";
import { type CutRange, cutVideo } from "@/lib/cut";
import { sql } from "@/lib/db";
import { newId } from "@/lib/ids";
import { uploadStream } from "@/lib/multipart";
import { checkRange, type TrimProblem } from "@/lib/trim-rules";
import {
	completeAddresses,
	createCapUpload,
	failAsset,
	getVideo,
	syncAsset,
	type Video,
} from "@/lib/videos";

const HEARTBEAT_MS = 5_000;

export type Trim = {
	assetId: string;
	status: "uploading" | "processing" | "ready" | "failed";
	progress: number | null;
	error: string | null;
};

export type TrimJob = { assetId: string; video: Video; range: CutRange };

export async function latestTrim(videoId: string): Promise<Trim | null> {
	const [trim] = await sql<Trim>`
		SELECT id AS "assetId", status, progress, error FROM assets
		WHERE video_id = ${videoId} AND kind = 'trim' AND status <> 'deleted'
		ORDER BY created_at DESC LIMIT 1`;
	return trim ?? null;
}

export async function openTrim(
	video: Video,
	start: unknown,
	end: unknown,
): Promise<TrimProblem | TrimJob> {
	const source = video.asset;
	if (video.state !== "ready" || !source?.durationSeconds) return "not_ready";
	const range = checkRange(start, end, source.durationSeconds);
	if (typeof range === "string") return range;
	const assetId = newId();
	const [opened] = await sql`
		INSERT INTO assets (id, video_id, kind, source_asset_id, trim_start, trim_end,
			duration_seconds, width, height, progress, heartbeat_at)
		SELECT ${assetId}, v.id, 'trim', ${source.id}, ${range.start}, ${range.end},
			${range.end - range.start}, ${source.width}, ${source.height}, 0, now()
		FROM videos v
		WHERE v.id = ${video.id} AND v.deleted_at IS NULL AND v.current_asset_id = ${source.id}
		ON CONFLICT (video_id) WHERE kind = 'trim' AND status IN ('uploading', 'processing')
		DO NOTHING
		RETURNING id`;
	return opened ? { assetId, video, range } : "already_trimming";
}

async function sourceAddress(video: Video) {
	if (video.asset?.mp4Url) return video.asset.mp4Url;
	if (video.asset) await completeAddresses(video.asset.id);
	return (await getVideo(video.id))?.asset?.mp4Url ?? null;
}

export async function runTrim(
	{ assetId, video, range }: TrimJob,
	limitMs: number,
) {
	const stop = new AbortController();
	const deadline = AbortSignal.timeout(limitMs);
	const length = range.end - range.start;
	let progress = 0;
	const beat = setInterval(async () => {
		try {
			const [open] = await sql`
				UPDATE assets SET heartbeat_at = now(), progress = ${progress}
				WHERE id = ${assetId} AND status = 'uploading' RETURNING id`;
			if (!open) stop.abort();
		} catch (error) {
			console.error(`Trim ${assetId} could not report: ${error}`);
		}
	}, HEARTBEAT_MS);
	let stopCut = () => {};
	try {
		const sourceUrl = await sourceAddress(video);
		if (!sourceUrl) return await failAsset(assetId, "no_source");
		if (!ffmpegPath) throw new Error("ffmpeg is missing");
		const target = await createCapUpload(video, assetId);
		const cut = await cutVideo({
			ffmpegPath: ffmpegPath as unknown as string,
			sourceUrl,
			range,
			signal: AbortSignal.any([stop.signal, deadline]),
			onProgress: (seconds) => {
				progress = Math.min(1, seconds / length);
			},
		});
		stopCut = cut.stop;
		await uploadStream(target, cut.output, () => ({
			durationInSecs: length,
			width: video.asset?.width ?? undefined,
			height: video.asset?.height ?? undefined,
		}));
		await sql`
			UPDATE assets SET status = 'processing', progress = NULL
			WHERE id = ${assetId} AND status = 'uploading'`;
		await syncAsset(assetId, true);
	} catch (error) {
		console.error(
			`Trim ${assetId} failed: ${error instanceof Error ? error.message : error}`,
		);
		stopCut();
		await failAsset(assetId, deadline.aborted ? "timed_out" : "failed");
	} finally {
		clearInterval(beat);
	}
}
