import "server-only";
import { askModel } from "@/lib/assembly";
import { sql } from "@/lib/db";
import { TITLE_PROMPT, tidyTitle } from "@/lib/title-text";
import { refreshWatchPage } from "@/lib/watch-cache";

const MOST_TEXT = 40_000;

export async function writeTitle(assetId: string) {
	const [video] = await sql<{ id: string; text: string }>`
		UPDATE transcripts t SET title_attempts = t.title_attempts + 1
		FROM videos v
		WHERE t.asset_id = ${assetId} AND t.status = 'ready' AND t.titled_at IS NULL
			AND v.current_asset_id = t.asset_id AND v.deleted_at IS NULL
			AND v.titled_by <> 'person'
		RETURNING v.id, left(t.text, ${MOST_TEXT}) AS text`;
	if (!video) return;
	const title = tidyTitle(
		await askModel(TITLE_PROMPT, `<transcript>\n${video.text}\n</transcript>`),
	);
	await sql`
		WITH done AS (
			UPDATE transcripts SET titled_at = now() WHERE asset_id = ${assetId}
		)
		UPDATE videos SET title = ${title}, titled_by = 'ai'
		WHERE id = ${video.id} AND ${title}::text IS NOT NULL
			AND current_asset_id = ${assetId} AND deleted_at IS NULL
			AND titled_by <> 'person'`;
	if (title) refreshWatchPage(video.id);
}

export async function untitledAssets() {
	const rows = await sql<{ id: string }>`
		SELECT t.asset_id AS id FROM transcripts t
		JOIN videos v ON v.current_asset_id = t.asset_id
		WHERE t.status = 'ready' AND t.titled_at IS NULL
			AND t.ready_at < now() - interval '2 minutes'
			AND v.deleted_at IS NULL AND v.titled_by <> 'person'
		ORDER BY t.title_attempts, t.ready_at DESC LIMIT 20`;
	return rows.map(({ id }) => id);
}
