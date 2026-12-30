import "server-only";
import { createHash } from "node:crypto";
import { sql } from "@/lib/db";

export const callerAddress = (headers: Headers) =>
	headers.get("x-real-ip") ??
	headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
	"unknown";

// Counts per fixed window in the database, so the limit holds across servers.
export async function allowed(
	name: string,
	who: string,
	limit: number,
	windowSeconds: number,
) {
	const key = createHash("sha256").update(`${name}:${who}`).digest("hex");
	const window = new Date(
		Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds * 1000,
	);
	const [row] = await sql<{ count: number }>`
		INSERT INTO rate_limits (key, window_start) VALUES (${key}, ${window})
		ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
		RETURNING count`;
	return (row?.count ?? 1) <= limit;
}

const recent = new Map<string, { until: number; count: number }>();

// Per server and in memory. It keeps one address from flooding the database
// through the public routes without a database call of its own.
export function allowedHere(
	name: string,
	who: string,
	limit: number,
	windowSeconds: number,
) {
	const now = Date.now();
	if (recent.size > 5_000) {
		for (const [key, value] of recent) {
			if (value.until < now) recent.delete(key);
		}
		if (recent.size > 20_000) recent.clear();
	}
	const key = `${name}:${who}`;
	const entry = recent.get(key);
	if (!entry || entry.until < now) {
		recent.set(key, { until: now + windowSeconds * 1000, count: 1 });
		return true;
	}
	entry.count += 1;
	return entry.count <= limit;
}
