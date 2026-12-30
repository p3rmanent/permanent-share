import "server-only";
import { CapApiError, capApi } from "@/lib/cap";
import { sql } from "@/lib/db";

async function deleteAtCap(capId: string) {
	try {
		await capApi("DELETE", `/videos/${encodeURIComponent(capId)}`);
	} catch (error) {
		if (!(error instanceof CapApiError && error.status === 404)) throw error;
	}
}

export async function queueCapDeletion(capId: string) {
	await sql`INSERT INTO cap_deletions (cap_id) VALUES (${capId}) ON CONFLICT DO NOTHING`;
}

// Claims rows by moving their next try forward, so two runs at the same time
// do not work on the same video and a crashed run is picked up again.
export async function runCapDeletions(limit = 20) {
	const due = await sql<{ capId: string; attempts: number }>`
		UPDATE cap_deletions SET attempts = attempts + 1,
			next_try_at = now() + make_interval(mins => LEAST(5 * power(2, LEAST(attempts, 8))::int, 720))
		WHERE cap_id IN (
			SELECT cap_id FROM cap_deletions
			WHERE done_at IS NULL AND next_try_at <= now()
			ORDER BY next_try_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
		)
		RETURNING cap_id AS "capId", attempts`;
	let failed = 0;
	await Promise.all(
		due.map(async ({ capId, attempts }) => {
			try {
				await deleteAtCap(capId);
				await sql`UPDATE cap_deletions SET done_at = now(), last_error = NULL WHERE cap_id = ${capId}`;
			} catch (error) {
				failed += 1;
				const reason = error instanceof Error ? error.message : "unknown";
				console.error(`Deletion ${capId} failed, try ${attempts}: ${reason}`);
				await sql`UPDATE cap_deletions SET last_error = ${reason} WHERE cap_id = ${capId}`;
			}
		}),
	);
	return { tried: due.length, failed };
}
