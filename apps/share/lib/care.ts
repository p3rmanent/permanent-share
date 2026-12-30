import "server-only";
import { sql } from "@/lib/db";
import { runCapDeletions } from "@/lib/deletions";
import { completeAddresses, failAsset, syncAsset } from "@/lib/videos";

const UPLOAD_DAYS = 7;

async function each<T extends { id: string }>(
	rows: T[],
	work: (row: T) => Promise<void>,
) {
	let failed = 0;
	for (const row of rows) {
		await work(row).catch((error) => {
			failed += 1;
			console.error(`Care for ${row.id} failed: ${error}`);
		});
	}
	return { checked: rows.length, failed };
}

export async function stopStuckTrims() {
	const stuck = await sql<{ id: string }>`
		SELECT id FROM assets
		WHERE kind = 'trim' AND status = 'uploading' AND heartbeat_at < now() - interval '5 minutes'`;
	return each(stuck, ({ id }) => failAsset(id, "interrupted"));
}

// The hourly safety net: it repeats whatever a request, a webhook or an app
// started and did not finish.
export async function takeCare() {
	const trims = await stopStuckTrims();
	const open = await each(
		await sql<{ id: string }>`
			SELECT id FROM assets
			WHERE status IN ('uploading', 'processing') AND cap_id IS NOT NULL
				AND NOT (kind = 'trim' AND status = 'uploading')
			ORDER BY checked_at NULLS FIRST LIMIT 60`,
		({ id }) => syncAsset(id, true),
	);
	const abandoned = await each(
		await sql<{ id: string }>`
			SELECT id FROM assets
			WHERE kind = 'original' AND status IN ('uploading', 'processing')
				AND created_at < now() - make_interval(days => ${UPLOAD_DAYS})`,
		({ id }) => failAsset(id, "upload_expired"),
	);
	await each(
		await sql<{ id: string }>`
			SELECT id FROM assets
			WHERE kind = 'trim' AND status = 'processing' AND created_at < now() - interval '1 day'`,
		({ id }) => failAsset(id, "failed"),
	);
	const addresses = await each(
		await sql<{ id: string }>`
			SELECT id FROM assets
			WHERE status = 'ready' AND (mp4_url IS NULL OR hls_url IS NULL OR poster_url IS NULL)
				AND ready_at > now() - interval '2 days'
			LIMIT 30`,
		({ id }) => completeAddresses(id),
	);
	const deletions = await runCapDeletions(50);
	await sql`DELETE FROM login_links WHERE expires_at < now() - interval '30 days'`;
	await sql`DELETE FROM used_sign_ins WHERE used_at < now() - interval '1 day'`;
	await sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`;
	await sql`DELETE FROM webhook_events WHERE received_at < now() - interval '30 days'`;
	await sql`DELETE FROM cap_deletions WHERE done_at < now() - interval '90 days'`;
	return { trims, open, abandoned, addresses, deletions };
}
