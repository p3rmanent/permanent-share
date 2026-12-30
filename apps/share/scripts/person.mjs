import "./env.mjs";
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const [action, given = ""] = process.argv.slice(2);
const email = given.trim().toLowerCase();
if (!["block", "unblock"].includes(action) || !email.includes("@")) {
	console.error("Usage: bun run person <block|unblock> <email>");
	process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

if (action === "block") {
	const [person] = await sql`
		INSERT INTO users (id, email, name, blocked_at)
		VALUES (${randomBytes(12).toString("hex")}, ${email}, ${email.split("@")[0]}, now())
		ON CONFLICT (email) DO UPDATE SET blocked_at = COALESCE(users.blocked_at, now())
		RETURNING id`;
	const ended = await sql`
		UPDATE sessions SET revoked_at = now()
		WHERE user_id = ${person.id} AND revoked_at IS NULL
		RETURNING kind`;
	await sql`
		UPDATE login_links SET used_at = now()
		WHERE user_id = ${person.id} AND used_at IS NULL`;
	const count = (kind) => ended.filter((row) => row.kind === kind).length;
	console.log(
		`Blocked. Ended ${count("web")} browser, ${count("app")} Mac app and ${count("key")} access key sessions. Their videos stay.`,
	);
} else {
	const [person] = await sql`
		UPDATE users SET blocked_at = NULL WHERE email = ${email} RETURNING id`;
	if (!person) {
		console.error("Nobody has this address.");
		process.exit(1);
	}
	console.log("Unblocked. They have to sign in again everywhere.");
}
