import "server-only";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import type { GooglePerson } from "@/lib/google";
import { hashToken, newId, newToken } from "@/lib/ids";

export type User = {
	id: string;
	email: string;
	name: string;
	pictureUrl: string | null;
};

type SessionKind = "web" | "app" | "key";

const secure = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = secure ? "__Host-ps_session" : "ps_session";
const WEB_SESSION_DAYS = 180;

async function userForToken(token: string, kinds: SessionKind[]) {
	const [user] = await sql<User>`
		WITH used AS (
			UPDATE sessions SET last_used_at = now()
			WHERE token_hash = ${hashToken(token)}
				AND (last_used_at IS NULL OR last_used_at < now() - interval '1 hour')
		)
		SELECT u.id, u.email, u.name, u.picture_url AS "pictureUrl"
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = ${hashToken(token)}
			AND s.kind = ANY(${kinds})
			AND s.revoked_at IS NULL
			AND (s.expires_at IS NULL OR s.expires_at > now())
			AND u.blocked_at IS NULL`;
	return user ?? null;
}

export async function currentUser() {
	const token = (await cookies()).get(SESSION_COOKIE)?.value;
	return token ? userForToken(token, ["web"]) : null;
}

export async function requestUser(request: Request) {
	const token = /^Bearer (\S+)$/i.exec(
		request.headers.get("authorization") ?? "",
	)?.[1];
	return token ? userForToken(token, ["app", "key"]) : null;
}

export async function createSession(
	userId: string,
	kind: SessionKind,
	label: string | null,
) {
	const token = newToken();
	await sql`
		INSERT INTO sessions (id, user_id, kind, token_hash, label, expires_at)
		VALUES (${newId()}, ${userId}, ${kind}, ${hashToken(token)}, ${label},
			${kind === "web" ? new Date(Date.now() + WEB_SESSION_DAYS * 86_400_000) : null})`;
	return token;
}

export async function startWebSession(userId: string) {
	const jar = await cookies();
	const previous = jar.get(SESSION_COOKIE)?.value;
	const token = await createSession(userId, "web", null);
	if (previous) await revokeToken(previous);
	jar.set(SESSION_COOKIE, token, {
		httpOnly: true,
		secure,
		sameSite: "lax",
		path: "/",
		maxAge: WEB_SESSION_DAYS * 86_400,
	});
}

const revokeToken = (token: string) =>
	sql`UPDATE sessions SET revoked_at = now() WHERE token_hash = ${hashToken(token)} AND revoked_at IS NULL`;

export async function endWebSession() {
	const jar = await cookies();
	const token = jar.get(SESSION_COOKIE)?.value;
	if (token) await revokeToken(token);
	jar.set(SESSION_COOKIE, "", { httpOnly: true, secure, path: "/", maxAge: 0 });
}

export async function redeemLoginLink(token: string) {
	const [link] = await sql<{ userId: string }>`
		UPDATE login_links SET used_at = now()
		WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()
			AND user_id IN (SELECT id FROM users WHERE blocked_at IS NULL)
		RETURNING user_id AS "userId"`;
	return link?.userId ?? null;
}

export async function claimState(state: string) {
	const [first] = await sql`
		INSERT INTO used_sign_ins (state_hash) VALUES (${hashToken(state)})
		ON CONFLICT DO NOTHING RETURNING state_hash`;
	return Boolean(first);
}

export async function userForGoogle(person: GooglePerson) {
	const [known] = await sql<{ id: string; blocked: boolean }>`
		UPDATE users SET name = CASE WHEN name_edited THEN name ELSE ${person.name} END,
			picture_url = ${person.pictureUrl}
		WHERE google_sub = ${person.sub}
		RETURNING id, blocked_at IS NOT NULL AS blocked`;
	if (known) return known.blocked ? "blocked" : { id: known.id };
	const [row] = await sql<{ id: string; blocked: boolean }>`
		INSERT INTO users AS u (id, email, name, picture_url, google_sub)
		VALUES (${newId()}, ${person.email}, ${person.name}, ${person.pictureUrl}, ${person.sub})
		ON CONFLICT (email) DO UPDATE SET google_sub = excluded.google_sub,
			name = CASE WHEN u.name_edited THEN u.name ELSE excluded.name END,
			picture_url = excluded.picture_url
		WHERE u.google_sub IS NULL
		RETURNING id, blocked_at IS NOT NULL AS blocked`;
	if (!row) return "other_account";
	return row.blocked ? "blocked" : { id: row.id };
}
