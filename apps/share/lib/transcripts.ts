import "server-only";
import {
	AssemblyError,
	type AssemblyTranscript,
	deleteTranscript,
	readTranscript,
	submitTranscript,
	webhooksReachUs,
} from "@/lib/assembly";
import { brand } from "@/lib/brand";
import { type CapVideoStatus, capApi } from "@/lib/cap";
import { sql } from "@/lib/db";
import { untitledAssets, writeTitle } from "@/lib/titles";
import { keyTerms, type Word } from "@/lib/transcripts-text";

const MOST_ATTEMPTS = 8;
const MOST_FAILED_ATTEMPTS = 3;
const RETRY_MINUTES = [1, 5, 15, 60, 180, 360, 720];
const NO_SPEECH =
	/no spoken audio|no speech|does not appear to contain audio|no audio (?:stream|track)|audio duration is too short/i;

export type Transcript = {
	status: "queued" | "processing" | "ready" | "empty" | "failed";
	language: string | null;
	words: Word[] | null;
};

const messageOf = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).slice(0, 500);

export async function getTranscript(assetId: string) {
	const [row] = await sql<Transcript>`
		SELECT status, language, words FROM transcripts WHERE asset_id = ${assetId}`;
	return row ?? null;
}

export async function startTranscript(assetId: string) {
	await sql`
		INSERT INTO transcripts (asset_id)
		SELECT a.id FROM assets a JOIN videos v ON v.id = a.video_id
		WHERE a.id = ${assetId} AND a.status = 'ready' AND v.deleted_at IS NULL
		ON CONFLICT DO NOTHING`;
	await submit(assetId);
	if (!webhooksReachUs()) await waitForTranscript(assetId);
}

async function audioUrl(asset: {
	id: string;
	capId: string;
	mp4Url: string | null;
}) {
	if (asset.mp4Url) return asset.mp4Url;
	const video = await capApi<CapVideoStatus>(
		"GET",
		`/videos/${encodeURIComponent(asset.capId)}/status`,
	);
	if (!video.mp4Url) throw new Error("The MP4 is not available yet");
	await sql`UPDATE assets SET mp4_url = ${video.mp4Url} WHERE id = ${asset.id} AND status = 'ready'`;
	return video.mp4Url;
}

async function submit(assetId: string) {
	const [asset] = await sql<{
		id: string;
		capId: string;
		mp4Url: string | null;
		attempts: number;
	}>`
		UPDATE transcripts t
		SET attempts = t.attempts + 1, next_try_at = now() + interval '2 minutes'
		FROM assets a JOIN videos v ON v.id = a.video_id
		WHERE t.asset_id = ${assetId} AND t.status = 'queued'
			AND (t.next_try_at IS NULL OR t.next_try_at <= now())
			AND a.id = t.asset_id AND a.status = 'ready' AND v.deleted_at IS NULL
		RETURNING a.id, a.cap_id AS "capId", a.mp4_url AS "mp4Url", t.attempts`;
	if (!asset) return;
	try {
		const glossary = await sql<{ term: string }>`
			SELECT term FROM glossary ORDER BY created_at DESC, term`;
		const sent = await submitTranscript({
			assetId,
			audioUrl: await audioUrl(asset),
			terms: keyTerms(glossary.map(({ term }) => term)),
			origin: brand.origin,
		});
		const saved = await sql`
			UPDATE transcripts SET status = 'processing', provider_id = ${sent.id},
				submitted_at = now(), next_try_at = NULL, error = NULL
			WHERE asset_id = ${assetId} AND status = 'queued' AND provider_id IS NULL
			RETURNING asset_id`;
		if (saved.length > 0) return;
		const [adopted] = await sql`
			SELECT 1 FROM transcripts WHERE asset_id = ${assetId} AND provider_id = ${sent.id}`;
		if (!adopted) await deleteTranscript(sent.id);
	} catch (error) {
		console.error(`Transcript for ${assetId}: ${messageOf(error)}`);
		const refused = error instanceof AssemblyError && error.status === 400;
		await tryAgain(
			assetId,
			null,
			asset.attempts,
			refused ? MOST_FAILED_ATTEMPTS : MOST_ATTEMPTS,
			messageOf(error),
		);
	}
}

async function tryAgain(
	assetId: string,
	providerId: string | null,
	attempts: number,
	most: number,
	error: string,
) {
	const minutes = RETRY_MINUTES[attempts - 1] ?? 720;
	await sql`
		UPDATE transcripts SET
			status = ${attempts >= most ? "failed" : "queued"},
			provider_id = NULL, error = ${error},
			next_try_at = now() + make_interval(mins => ${minutes})
		WHERE asset_id = ${assetId} AND status IN ('queued', 'processing')
			AND provider_id IS NOT DISTINCT FROM ${providerId}`;
}

async function forget(assetId: string, providerId: string) {
	await deleteTranscript(providerId);
	await sql`
		UPDATE transcripts SET provider_deleted_at = now()
		WHERE asset_id = ${assetId} AND provider_id = ${providerId}`;
}

export async function checkTranscript(assetId: string, force = false) {
	const [row] = await sql<{
		providerId: string;
		attempts: number;
		overdue: boolean;
	}>`
		UPDATE transcripts SET checked_at = now()
		WHERE asset_id = ${assetId} AND status = 'processing' AND provider_id IS NOT NULL
			AND (${force} OR checked_at IS NULL OR checked_at < now() - interval '4 seconds')
		RETURNING provider_id AS "providerId", attempts,
			submitted_at < now() - interval '6 hours' AS overdue`;
	if (!row) return;
	let result: AssemblyTranscript;
	try {
		result = await readTranscript(row.providerId);
	} catch (error) {
		if (!(error instanceof AssemblyError && error.status === 404)) throw error;
		await tryAgain(
			assetId,
			row.providerId,
			row.attempts,
			MOST_FAILED_ATTEMPTS,
			messageOf(error),
		);
		return;
	}
	if (result.status === "completed") {
		await save(assetId, result);
	} else if (result.status === "error" && NO_SPEECH.test(result.error ?? "")) {
		await save(assetId, { ...result, text: null, words: null });
	} else if (result.status === "error" || row.overdue) {
		await deleteTranscript(row.providerId).catch((error) =>
			console.error(messageOf(error)),
		);
		await tryAgain(
			assetId,
			row.providerId,
			row.attempts,
			MOST_FAILED_ATTEMPTS,
			(result.error ?? "The transcript took too long").slice(0, 500),
		);
	}
}

async function save(assetId: string, result: AssemblyTranscript) {
	const words = (result.words ?? [])
		.filter((word) => word.text.trim())
		.map(({ text, start, end }) => ({ text, start, end }));
	const empty = words.length === 0;
	const saved = await sql`
		UPDATE transcripts t SET
			status = ${empty ? "empty" : "ready"},
			language = ${empty ? null : result.language_code},
			text = ${empty ? null : result.text},
			words = ${empty ? null : JSON.stringify(words)}::jsonb,
			error = NULL, ready_at = now()
		FROM assets a JOIN videos v ON v.id = a.video_id
		WHERE t.asset_id = ${assetId} AND t.status = 'processing'
			AND t.provider_id = ${result.id}
			AND a.id = t.asset_id AND a.status = 'ready' AND v.deleted_at IS NULL
		RETURNING t.asset_id`;
	if (saved.length > 0 && !empty) {
		await writeTitle(assetId).catch((error) =>
			console.error(`Title for ${assetId}: ${messageOf(error)}`),
		);
	}
	await forget(assetId, result.id);
}

export async function receiveTranscript(assetId: string, providerId: string) {
	const [row] = await sql<{ providerId: string | null }>`
		UPDATE transcripts SET
			provider_id = COALESCE(provider_id, ${providerId}),
			status = CASE WHEN status = 'queued' THEN 'processing' ELSE status END,
			submitted_at = COALESCE(submitted_at, now())
		WHERE asset_id = ${assetId} AND status IN ('queued', 'processing')
		RETURNING provider_id AS "providerId"`;
	if (row?.providerId === providerId) {
		await checkTranscript(assetId, true);
		return;
	}
	const [known] = await sql`
		SELECT 1 FROM transcripts WHERE asset_id = ${assetId} AND provider_id = ${providerId}`;
	if (!known) await deleteTranscript(providerId);
}

async function waitForTranscript(assetId: string) {
	const deadline = Date.now() + 4 * 60_000;
	while (Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 5_000));
		await checkTranscript(assetId).catch((error) =>
			console.error(messageOf(error)),
		);
		const row = await getTranscript(assetId);
		if (row?.status !== "processing") return;
	}
}

export async function catchUpTranscript(assetId: string) {
	await submit(assetId);
	await checkTranscript(assetId);
}

export async function sweepTranscripts() {
	const jobs: (() => Promise<unknown>)[] = [];
	const gone = await sql<{ assetId: string; providerId: string | null }>`
		SELECT t.asset_id AS "assetId",
			CASE WHEN t.provider_deleted_at IS NULL THEN t.provider_id END AS "providerId"
		FROM transcripts t JOIN assets a ON a.id = t.asset_id JOIN videos v ON v.id = a.video_id
		WHERE a.status = 'deleted' OR v.deleted_at IS NOT NULL LIMIT 50`;
	for (const { assetId, providerId } of gone) {
		jobs.push(async () => {
			if (providerId) await deleteTranscript(providerId);
			await sql`DELETE FROM transcripts WHERE asset_id = ${assetId}`;
		});
	}
	const missing = await sql<{ id: string }>`
		SELECT a.id FROM assets a JOIN videos v ON v.id = a.video_id
		LEFT JOIN transcripts t ON t.asset_id = a.id
		WHERE a.status = 'ready' AND v.deleted_at IS NULL AND t.asset_id IS NULL
			AND a.ready_at < now() - interval '2 minutes' LIMIT 20`;
	for (const { id } of missing) jobs.push(() => startTranscript(id));
	const open = await sql<{ id: string }>`
		SELECT t.asset_id AS id FROM transcripts t
		JOIN assets a ON a.id = t.asset_id JOIN videos v ON v.id = a.video_id
		WHERE a.status = 'ready' AND v.deleted_at IS NULL
			AND (t.status = 'processing'
				OR (t.status = 'queued' AND (t.next_try_at IS NULL OR t.next_try_at <= now())))
		ORDER BY t.checked_at NULLS FIRST LIMIT 50`;
	for (const { id } of open) jobs.push(() => catchUpTranscript(id));
	const kept = await sql<{ assetId: string; providerId: string }>`
		SELECT asset_id AS "assetId", provider_id AS "providerId" FROM transcripts
		WHERE status IN ('ready', 'empty') AND provider_id IS NOT NULL
			AND provider_deleted_at IS NULL LIMIT 50`;
	for (const { assetId, providerId } of kept) {
		jobs.push(() => forget(assetId, providerId));
	}
	for (const id of await untitledAssets()) jobs.push(() => writeTitle(id));
	const results = await Promise.allSettled(jobs.map((job) => job()));
	let failed = 0;
	for (const result of results) {
		if (result.status === "rejected") {
			failed++;
			console.error(messageOf(result.reason));
		}
	}
	return { jobs: jobs.length, failed };
}
