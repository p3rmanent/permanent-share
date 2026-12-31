import "server-only";
import { after } from "next/server";
import { brand } from "@/lib/brand";
import {
	CapApiError,
	type CapUpload,
	type CapVideoStatus,
	capApi,
} from "@/lib/cap";
import { sql } from "@/lib/db";
import { queueCapDeletion, runCapDeletions } from "@/lib/deletions";
import { newId, newVideoId } from "@/lib/ids";
import { onAssetReady } from "@/lib/on-ready";
import { refreshWatchPage } from "@/lib/watch-cache";

export type VideoState =
	| "waiting"
	| "processing"
	| "ready"
	| "failed"
	| "deleted";

export type Asset = {
	id: string;
	videoId: string;
	kind: "original" | "trim";
	capId: string | null;
	status: "uploading" | "processing" | "ready" | "failed" | "deleted";
	error: string | null;
	hlsUrl: string | null;
	mp4Url: string | null;
	posterUrl: string | null;
	durationSeconds: number | null;
	width: number | null;
	height: number | null;
};

export type Video = {
	id: string;
	url: string;
	title: string;
	ownerId: string;
	ownerName: string;
	folderId: string | null;
	createdAt: Date;
	state: VideoState;
	error: string | null;
	asset: Asset | null;
};

type VideoRow = Omit<Video, "url" | "state" | "error"> & { deleted: boolean };

export const videoUrl = (id: string) => `${brand.origin}/${id}`;

function stateOf(row: VideoRow): VideoState {
	if (row.deleted) return "deleted";
	switch (row.asset?.status) {
		case "ready":
			return "ready";
		case "processing":
			return "processing";
		case "failed":
		case "deleted":
			return "failed";
		default:
			return "waiting";
	}
}

export async function getVideo(id: string): Promise<Video | null> {
	const [row] = await sql<VideoRow>`
		SELECT v.id, v.title, v.owner_id AS "ownerId", u.name AS "ownerName",
			v.folder_id AS "folderId", v.created_at AS "createdAt",
			v.deleted_at IS NOT NULL AS deleted,
			CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object(
				'id', a.id, 'videoId', a.video_id, 'kind', a.kind, 'capId', a.cap_id,
				'status', a.status, 'error', a.error, 'hlsUrl', a.hls_url,
				'mp4Url', a.mp4_url, 'posterUrl', a.poster_url,
				'durationSeconds', a.duration_seconds, 'width', a.width, 'height', a.height
			) END AS asset
		FROM videos v JOIN users u ON u.id = v.owner_id
		LEFT JOIN LATERAL (
			SELECT * FROM assets
			WHERE video_id = v.id
				AND (id = v.current_asset_id OR (v.current_asset_id IS NULL AND kind = 'original'))
			ORDER BY created_at DESC LIMIT 1
		) a ON true
		WHERE v.id = ${id}`;
	if (!row) return null;
	const { deleted: _, ...video } = row;
	return {
		...video,
		url: videoUrl(row.id),
		state: stateOf(row),
		error: row.asset?.error ?? null,
	};
}

export async function createVideo(input: {
	ownerId: string;
	title: string;
	clientKey: string;
	source: "app" | "cli" | "web";
}) {
	const [row] = await sql<{ id: string }>`
		INSERT INTO videos (id, owner_id, title, client_key, source, titled_by)
		VALUES (${newVideoId()}, ${input.ownerId}, ${input.title}, ${input.clientKey}, ${input.source},
			${input.source === "app" ? "app" : "person"})
		ON CONFLICT (owner_id, client_key) DO UPDATE SET client_key = excluded.client_key
		RETURNING id`;
	if (!row) throw new Error("The video was not created");
	return { id: row.id, url: videoUrl(row.id) };
}

type UploadAccess = Pick<CapUpload, "token" | "uploadUrl" | "expiresAt"> & {
	capVideoId: string;
};

async function renewUpload(capId: string): Promise<UploadAccess | null> {
	try {
		const upload = await capApi<CapUpload>(
			"POST",
			`/uploads/${encodeURIComponent(capId)}/token`,
		);
		return {
			capVideoId: capId,
			token: upload.token,
			uploadUrl: upload.uploadUrl,
			expiresAt: upload.expiresAt,
		};
	} catch (error) {
		if (
			error instanceof CapApiError &&
			[404, 409, 410].includes(error.status)
		) {
			return null;
		}
		throw error;
	}
}

export async function openUpload(
	video: Pick<Video, "id" | "ownerId">,
	restart: boolean,
): Promise<UploadAccess & { assetId: string }> {
	const [open] = await sql<{ id: string; capId: string | null }>`
		SELECT id, cap_id AS "capId" FROM assets
		WHERE video_id = ${video.id} AND kind = 'original' AND status = 'uploading'
		ORDER BY created_at DESC LIMIT 1`;
	if (open && !restart && open.capId) {
		const access = await renewUpload(open.capId);
		if (access) return { ...access, assetId: open.id };
	}
	let assetId = open?.id;
	if (!assetId || open?.capId) {
		if (open) {
			if (open.capId) await queueCapDeletion(open.capId);
			await sql`UPDATE assets SET status = 'failed', error = 'restarted' WHERE id = ${open.id}`;
		}
		assetId = newId();
		await sql`INSERT INTO assets (id, video_id, kind) VALUES (${assetId}, ${video.id}, 'original')`;
	}
	return { assetId, ...(await createCapUpload(video, assetId)) };
}

export async function createCapUpload(
	video: Pick<Video, "id" | "ownerId">,
	assetId: string,
): Promise<UploadAccess> {
	const upload = await capApi<CapUpload>(
		"POST",
		"/uploads",
		{ name: video.id, userId: video.ownerId, maxResolutionTier: "1440p" },
		`asset-${assetId}`,
	);
	const [open] = await sql`
		UPDATE assets SET cap_id = ${upload.videoId}
		WHERE id = ${assetId} AND status = 'uploading' RETURNING id`;
	if (!open) {
		await queueCapDeletion(upload.videoId);
		throw new Error(`Asset ${assetId} was closed before its upload opened`);
	}
	return {
		capVideoId: upload.videoId,
		token: upload.token,
		uploadUrl: upload.uploadUrl,
		expiresAt: upload.expiresAt,
	};
}

export async function markUploaded(
	videoId: string,
	info: { durationSeconds?: number; width?: number; height?: number },
) {
	await sql`
		UPDATE assets SET status = 'processing',
			duration_seconds = COALESCE(${info.durationSeconds ?? null}, duration_seconds),
			width = COALESCE(${info.width ?? null}, width),
			height = COALESCE(${info.height ?? null}, height)
		WHERE video_id = ${videoId} AND kind = 'original' AND status = 'uploading' AND cap_id IS NOT NULL`;
}

type CapStatus = CapVideoStatus & { duration?: number | null };

const capStatus = (capId: string) =>
	capApi<CapStatus>("GET", `/videos/${encodeURIComponent(capId)}/status`);

export async function failAsset(assetId: string, error: string) {
	await sql`
		WITH failed AS (
			UPDATE assets SET status = 'failed', error = ${error}, progress = NULL
			WHERE id = ${assetId} AND status IN ('uploading', 'processing')
			RETURNING cap_id
		)
		INSERT INTO cap_deletions (cap_id)
		SELECT cap_id FROM failed WHERE cap_id IS NOT NULL
		ON CONFLICT DO NOTHING`;
}

export async function syncAsset(assetId: string, force = false) {
	const [asset] = await sql<{ capId: string }>`
		UPDATE assets SET checked_at = now()
		WHERE id = ${assetId} AND cap_id IS NOT NULL
			AND status IN ('uploading', 'processing')
			AND (${force} OR checked_at IS NULL OR checked_at < now() - interval '1500 milliseconds')
		RETURNING cap_id AS "capId"`;
	if (!asset) return;
	const video = await capStatus(asset.capId).catch((error) => {
		if (error instanceof CapApiError && error.status === 404) return null;
		throw error;
	});
	if (!video) return failAsset(assetId, "missing");
	if (video.status === "errored") {
		return failAsset(assetId, video.errorReason ?? "errored");
	}
	const hlsFailed =
		video.outputs?.hls === "failed" || video.outputs?.hls === "none";
	if (
		video.status !== "ready" ||
		!(video.hlsUrl || (hlsFailed && video.mp4Url))
	) {
		if (video.status === "processing") {
			await sql`UPDATE assets SET status = 'processing' WHERE id = ${assetId} AND status = 'uploading'`;
		}
		return;
	}
	const [ready] = await sql<Asset>`
		WITH done AS (
			UPDATE assets a SET status = 'ready', ready_at = now(), progress = NULL,
				hls_url = ${video.hlsUrl}, mp4_url = ${video.mp4Url}, poster_url = ${video.posterUrl},
				duration_seconds = COALESCE(${video.duration ?? null}, a.duration_seconds),
				width = COALESCE(${video.width}, a.width), height = COALESCE(${video.height}, a.height)
			FROM videos v
			WHERE a.id = ${assetId} AND a.status IN ('uploading', 'processing')
				AND v.id = a.video_id AND v.deleted_at IS NULL
			RETURNING a.*
		), shown AS (
			UPDATE videos v SET current_asset_id = done.id FROM done
			WHERE v.id = done.video_id AND (v.current_asset_id IS NULL OR done.kind = 'trim')
			RETURNING v.id
		), replaced AS (
			UPDATE assets a SET status = 'deleted', hls_url = NULL, mp4_url = NULL, poster_url = NULL
			FROM done
			WHERE done.kind = 'trim' AND a.video_id = done.video_id AND a.id <> done.id
				AND a.status <> 'deleted'
			RETURNING a.id, a.cap_id
		), queued AS (
			INSERT INTO cap_deletions (cap_id)
			SELECT cap_id FROM replaced WHERE cap_id IS NOT NULL
			ON CONFLICT DO NOTHING
		), forgotten AS (
			DELETE FROM transcripts WHERE asset_id IN (SELECT id FROM replaced)
				AND (provider_id IS NULL OR provider_deleted_at IS NOT NULL)
		)
		SELECT id, video_id AS "videoId", kind, cap_id AS "capId", status, error,
			hls_url AS "hlsUrl", mp4_url AS "mp4Url", poster_url AS "posterUrl",
			duration_seconds AS "durationSeconds", width, height
		FROM done`;
	if (!ready) return;
	refreshWatchPage(ready.videoId);
	if (ready.kind === "trim") await runCapDeletions();
	await onAssetReady(ready);
}

export async function syncByCapId(capId: string) {
	const [asset] = await sql<{
		id: string;
	}>`SELECT id FROM assets WHERE cap_id = ${capId}`;
	if (asset) await syncAsset(asset.id, true);
}

export async function completeAddresses(assetId: string) {
	const [asset] = await sql<{ capId: string }>`
		SELECT cap_id AS "capId" FROM assets
		WHERE id = ${assetId} AND status = 'ready' AND cap_id IS NOT NULL
			AND (mp4_url IS NULL OR hls_url IS NULL OR poster_url IS NULL)`;
	if (!asset) return;
	const video = await capStatus(asset.capId);
	await sql`
		UPDATE assets SET mp4_url = COALESCE(mp4_url, ${video.mp4Url}),
			hls_url = COALESCE(hls_url, ${video.hlsUrl}),
			poster_url = COALESCE(poster_url, ${video.posterUrl})
		WHERE id = ${assetId} AND status = 'ready'`;
}

export async function deleteVideo(id: string) {
	await sql`
		WITH video AS (
			UPDATE videos SET deleted_at = COALESCE(deleted_at, now()) WHERE id = ${id}
			RETURNING id
		), gone AS (
			UPDATE assets a SET status = 'deleted', hls_url = NULL, mp4_url = NULL, poster_url = NULL
			FROM video WHERE a.video_id = video.id AND a.status <> 'deleted'
			RETURNING a.id, a.cap_id
		), forgotten AS (
			DELETE FROM transcripts WHERE asset_id IN (SELECT id FROM gone)
				AND (provider_id IS NULL OR provider_deleted_at IS NOT NULL)
		)
		INSERT INTO cap_deletions (cap_id)
		SELECT cap_id FROM gone WHERE cap_id IS NOT NULL
		ON CONFLICT DO NOTHING`;
	refreshWatchPage(id);
	after(() => runCapDeletions());
}

export async function renameVideo(id: string, title: string) {
	await sql`UPDATE videos SET title = ${title}, titled_by = 'person' WHERE id = ${id}`;
	refreshWatchPage(id);
}

export const cleanTitle = (value: unknown) =>
	typeof value === "string" ? value.trim().slice(0, 200) : "";
