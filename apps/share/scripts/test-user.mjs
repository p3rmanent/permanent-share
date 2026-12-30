import "./env.mjs";
import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const [email = "test-one@permanent.is", kind = "app"] = process.argv.slice(2);
if (!email.startsWith("test-")) {
	console.error("Test accounts start with test-");
	process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const token = randomBytes(32).toString("base64url");
const id = randomBytes(12).toString("hex");
const [user] = await sql`
	INSERT INTO users (id, email, name) VALUES (${id}, ${email}, ${"Test Person"})
	ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id`;
await sql`
	INSERT INTO sessions (id, user_id, kind, token_hash, label, expires_at)
	VALUES (${randomBytes(12).toString("hex")}, ${user.id}, ${kind},
		${createHash("sha256").update(token).digest("hex")}, 'test', now() + interval '2 days')`;
process.stdout.write(token);
