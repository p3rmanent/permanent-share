import "server-only";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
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
	const token = await createSession(userId, "web", null);
	(await cookies()).set(SESSION_COOKIE, token, {
		httpOnly: true,
		secure,
		sameSite: "lax",
		path: "/",
		maxAge: WEB_SESSION_DAYS * 86_400,
	});
}

export async function endWebSession() {
	const jar = await cookies();
	const token = jar.get(SESSION_COOKIE)?.value;
	if (token) {
		await sql`UPDATE sessions SET revoked_at = now() WHERE token_hash = ${hashToken(token)}`;
	}
	jar.delete(SESSION_COOKIE);
}

export async function redeemLoginLink(token: string) {
	const [link] = await sql<{ userId: string }>`
		UPDATE login_links SET used_at = now()
		WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()
			AND user_id IN (SELECT id FROM users WHERE blocked_at IS NULL)
		RETURNING user_id AS "userId"`;
	return link?.userId ?? null;
}

export function safeNext(next: string | null | undefined) {
	if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
		return "/library";
	}
	return next;
}
