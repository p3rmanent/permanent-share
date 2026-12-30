import "./env.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
const folder = new URL("../db/migrations/", import.meta.url);

await sql.query(
	"CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
);
const applied = new Set(
	(await sql.query("SELECT name FROM schema_migrations")).map(
		(row) => row.name,
	),
);

for (const name of readdirSync(folder).sort()) {
	if (!name.endsWith(".sql") || applied.has(name)) continue;
	const statements = readFileSync(new URL(name, folder), "utf8")
		.split(/;\s*\n/)
		.map((statement) => statement.trim())
		.filter(Boolean);
	await sql.transaction([
		...statements.map((statement) => sql.query(statement)),
		sql.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]),
	]);
	console.log(`Applied ${name}`);
}
console.log("Database is up to date");
