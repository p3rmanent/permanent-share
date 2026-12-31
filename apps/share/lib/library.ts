import "server-only";
import { sql } from "@/lib/db";
import { newId } from "@/lib/ids";
import { type VideoState, videoUrl } from "@/lib/videos";

export const PAGE_SIZE = 48;
export const MAX_TERMS = 300;

export type Folder = { id: string; name: string; videos: number };

export type LibraryVideo = {
	id: string;
	url: string;
	title: string;
	ownerId: string;
	ownerName: string;
	folderId: string | null;
	folderName: string | null;
	createdAt: string;
	state: Exclude<VideoState, "deleted">;
	error: string | null;
	assetId: string | null;
	posterUrl: string | null;
	durationSeconds: number | null;
	trimId: string | null;
	trimStatus: "uploading" | "processing" | "failed" | null;
	trimProgress: number | null;
	trimError: string | null;
	snippet: string | null;
};

type Row = Omit<LibraryVideo, "url" | "state" | "createdAt"> & {
	status: string | null;
	createdAt: Date;
};

const stateOf = (status: string | null): LibraryVideo["state"] =>
	status === "ready" || status === "processing"
		? status
		: status === "failed" || status === "deleted"
			? "failed"
			: "waiting";

const wholeWords = (snippet: string | null, query: string) =>
	snippet && snippet.toLowerCase().indexOf(query.toLowerCase()) >= 50
		? snippet.replace(/^\S*\s+/, "")
		: snippet;

const likePattern = (text: string) =>
	`%${text.replace(/[\\%_]/g, (sign) => `\\${sign}`)}%`;

export async function listVideos(filter: {
	query: string;
	folderId: string | null;
	ownerId: string | null;
	page: number;
}) {
	const pattern = filter.query ? likePattern(filter.query) : null;
	const rows = await sql<Row>`
		SELECT v.id, v.title, u.id AS "ownerId", u.name AS "ownerName", v.folder_id AS "folderId",
			f.name AS "folderName", v.created_at AS "createdAt",
			a.status, a.error, a.id AS "assetId", a.poster_url AS "posterUrl",
			a.duration_seconds AS "durationSeconds",
			t.id AS "trimId", t.status AS "trimStatus", t.progress AS "trimProgress",
			t.error AS "trimError",
			CASE WHEN ${pattern}::text IS NOT NULL AND s.text ILIKE ${pattern}
				THEN substr(s.text,
					GREATEST(1, strpos(lower(s.text), lower(${filter.query})) - 50), 160)
			END AS snippet
		FROM videos v
		JOIN users u ON u.id = v.owner_id
		LEFT JOIN folders f ON f.id = v.folder_id
		LEFT JOIN LATERAL (
			SELECT * FROM assets
			WHERE video_id = v.id
				AND (id = v.current_asset_id OR (v.current_asset_id IS NULL AND kind = 'original'))
			ORDER BY created_at DESC LIMIT 1
		) a ON true
		LEFT JOIN LATERAL (
			SELECT * FROM assets
			WHERE video_id = v.id AND kind = 'trim' AND created_at > a.created_at
				AND (status IN ('uploading', 'processing')
					OR (status = 'failed' AND created_at > now() - interval '1 day'))
			ORDER BY created_at DESC LIMIT 1
		) t ON true
		LEFT JOIN transcripts s ON s.asset_id = v.current_asset_id
		WHERE v.deleted_at IS NULL
			AND (${filter.ownerId}::text IS NULL OR v.owner_id = ${filter.ownerId})
			AND (${filter.folderId}::text IS NULL OR v.folder_id = ${filter.folderId})
			AND (${pattern}::text IS NULL OR v.title ILIKE ${pattern} OR s.text ILIKE ${pattern})
		ORDER BY v.created_at DESC, v.id
		LIMIT ${PAGE_SIZE + 1} OFFSET ${(filter.page - 1) * PAGE_SIZE}`;
	const videos: LibraryVideo[] = rows
		.slice(0, PAGE_SIZE)
		.map(({ status, createdAt, ...row }) => ({
			...row,
			snippet: wholeWords(row.snippet, filter.query),
			url: videoUrl(row.id),
			createdAt: new Date(createdAt).toISOString(),
			state: stateOf(status),
		}));
	return { videos, more: rows.length > PAGE_SIZE };
}

export const listFolders = (ownerId: string | null) => sql<Folder>`
	SELECT f.id, f.name, count(v.id)::int AS videos
	FROM folders f LEFT JOIN videos v ON v.folder_id = f.id AND v.deleted_at IS NULL
		AND (${ownerId}::text IS NULL OR v.owner_id = ${ownerId})
	GROUP BY f.id ORDER BY lower(f.name)`;

export async function createFolder(name: string, userId: string) {
	const [folder] = await sql<{ id: string }>`
		INSERT INTO folders (id, name, created_by) VALUES (${newId()}, ${name}, ${userId})
		ON CONFLICT (lower(name)) DO NOTHING RETURNING id`;
	return folder?.id ?? null;
}

export async function renameFolder(id: string, name: string) {
	const [taken] = await sql`
		SELECT 1 FROM folders WHERE lower(name) = lower(${name}) AND id <> ${id}`;
	if (taken) return false;
	await sql`UPDATE folders SET name = ${name} WHERE id = ${id}`;
	return true;
}

export const deleteFolder = (id: string) =>
	sql`DELETE FROM folders WHERE id = ${id}`;

export async function moveVideo(id: string, folderId: string | null) {
	const [moved] = await sql`
		UPDATE videos SET folder_id = ${folderId}
		WHERE id = ${id} AND deleted_at IS NULL
			AND (${folderId}::text IS NULL OR EXISTS (SELECT 1 FROM folders WHERE id = ${folderId}))
		RETURNING id`;
	return Boolean(moved);
}

export type Term = { id: string; term: string };

export const listTerms = () => sql<Term>`
	SELECT id, term FROM glossary ORDER BY lower(term)`;

export async function addTerm(term: string) {
	const [added] = await sql`
		INSERT INTO glossary (id, term)
		SELECT ${newId()}, ${term} WHERE (SELECT count(*) FROM glossary) < ${MAX_TERMS}
		ON CONFLICT (lower(term)) DO NOTHING RETURNING id`;
	return Boolean(added);
}

export const removeTerm = (id: string) =>
	sql`DELETE FROM glossary WHERE id = ${id}`;

export type AccessKey = {
	id: string;
	label: string | null;
	createdAt: Date;
	lastUsedAt: Date | null;
};

export const listKeys = (userId: string) => sql<AccessKey>`
	SELECT id, label, created_at AS "createdAt", last_used_at AS "lastUsedAt"
	FROM sessions
	WHERE user_id = ${userId} AND kind = 'key' AND revoked_at IS NULL
		AND (expires_at IS NULL OR expires_at > now())
	ORDER BY created_at DESC`;

export const revokeKey = (userId: string, id: string) => sql`
	UPDATE sessions SET revoked_at = now()
	WHERE id = ${id} AND user_id = ${userId} AND kind = 'key' AND revoked_at IS NULL`;
