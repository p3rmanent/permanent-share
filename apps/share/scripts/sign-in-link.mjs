import "./env.mjs";
import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const [email, name, hours = "168"] = process.argv.slice(2);
if (!email || !name) {
	console.error('Usage: bun run sign-in-link <email> "<name>" [hours]');
	process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const id = randomBytes(12).toString("hex");

const [user] = await sql`
	INSERT INTO users (id, email, name) VALUES (${id}, ${email.toLowerCase()}, ${name})
	ON CONFLICT (email) DO UPDATE SET email = excluded.email
	RETURNING id`;
await sql`
	INSERT INTO login_links (token_hash, user_id, expires_at)
	VALUES (${hash}, ${user.id}, now() + make_interval(hours => ${Number(hours)}))`;

const origin = process.env.SITE_URL ?? "https://share.prmnt.is";
console.log(`${origin}/welcome#${token}`);
