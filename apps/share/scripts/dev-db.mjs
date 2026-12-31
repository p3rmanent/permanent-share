import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { neon } from "@neondatabase/serverless";

const lane = process.argv[2];
if (!/^[a-z]{2,20}$/.test(lane ?? "")) {
	console.error("Usage: node scripts/dev-db.mjs <lane, lower-case letters>");
	process.exit(1);
}

const read = (file) =>
	Object.fromEntries(
		readFileSync(file, "utf8")
			.split("\n")
			.map((line) => /^([A-Z_]+)="?([^"]*)"?$/.exec(line))
			.filter(Boolean)
			.map((match) => [match[1], match[2]]),
	);

const base = `${homedir()}/permanent-share`;
const admin = read(`${base}/neon.env`);
const secrets = read(`${base}/secrets.env`);
const name = `dev_${lane}`;

const sql = neon(admin.DATABASE_URL_UNPOOLED);
const [found] = await sql`SELECT 1 FROM pg_database WHERE datname = ${name}`;
if (!found) await sql.query(`CREATE DATABASE ${name}`);

const forLane = (value) => {
	const url = new URL(value);
	url.pathname = `/${name}`;
	return url.toString();
};
const port = process.argv[3] ?? "3000";
const values = {
	DATABASE_URL: forLane(admin.DATABASE_URL),
	DATABASE_URL_UNPOOLED: forLane(admin.DATABASE_URL_UNPOOLED),
	CAP_SECRET_KEY: secrets.CAP_SECRET_KEY,
	ASSEMBLY_API_KEY: secrets.ASSEMBLY_API_KEY,
	CAP_WEBHOOK_SECRET: randomBytes(24).toString("hex"),
	SIGN_IN_DOMAIN: "example.org",
	SITE_URL: `http://localhost:${port}`,
};
if (existsSync(".env.local")) console.log("Replacing .env.local");
writeFileSync(
	".env.local",
	Object.entries(values)
		.map(([key, value]) => `${key}="${value}"`)
		.join("\n"),
	{ mode: 0o600 },
);
console.log(`Ready: database ${name}. Now run: node scripts/migrate.mjs`);
