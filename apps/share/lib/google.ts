import { createHash } from "node:crypto";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";

export const signInDomain = () =>
	process.env.SIGN_IN_DOMAIN?.trim().toLowerCase() || null;

export type Provider = {
	issuers: string[];
	authorizeUrl: string;
	tokenUrl: string;
	keysUrl: string;
	clientId: string;
	clientSecret: string;
	redirectUri: string;
};

export type SignInAttempt = { state: string; nonce: string; verifier: string };

export type GooglePerson = {
	sub: string;
	email: string;
	name: string;
	pictureUrl: string | null;
};

export type Refusal =
	| "cancelled"
	| "expired"
	| "refused"
	| "other_domain"
	| "unverified"
	| "unavailable";

export class SignInRefused extends Error {
	readonly reason: Refusal;
	constructor(reason: Refusal, detail: string) {
		super(detail);
		this.reason = reason;
	}
}

export const googleEndpoints = {
	issuers: ["https://accounts.google.com", "accounts.google.com"],
	authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
	tokenUrl: "https://oauth2.googleapis.com/token",
	keysUrl: "https://www.googleapis.com/oauth2/v3/certs",
};

export function authorizeUrl(provider: Provider, attempt: SignInAttempt) {
	const url = new URL(provider.authorizeUrl);
	url.search = new URLSearchParams({
		client_id: provider.clientId,
		redirect_uri: provider.redirectUri,
		response_type: "code",
		scope: "openid email profile",
		state: attempt.state,
		nonce: attempt.nonce,
		code_challenge: createHash("sha256")
			.update(attempt.verifier)
			.digest("base64url"),
		code_challenge_method: "S256",
		hd: signInDomain() ?? "",
		prompt: "select_account",
	}).toString();
	return url.toString();
}

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function keySet(url: string) {
	const known = keySets.get(url);
	if (known) return known;
	const keys = createRemoteJWKSet(new URL(url));
	keySets.set(url, keys);
	return keys;
}

async function exchangeCode(
	provider: Provider,
	code: string,
	verifier: string,
) {
	const response = await fetch(provider.tokenUrl, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code,
			client_id: provider.clientId,
			client_secret: provider.clientSecret,
			redirect_uri: provider.redirectUri,
			code_verifier: verifier,
		}),
		signal: AbortSignal.timeout(10_000),
	}).catch(() => {
		throw new SignInRefused("unavailable", "The token request did not finish");
	});
	const body = (await response.json().catch(() => null)) as {
		id_token?: unknown;
	} | null;
	if (response.status >= 500) {
		throw new SignInRefused("unavailable", `Token status ${response.status}`);
	}
	if (!response.ok || typeof body?.id_token !== "string") {
		throw new SignInRefused("refused", `Token status ${response.status}`);
	}
	return body.id_token;
}

// Google only vouches for an address it hosts itself: `hd` names the Workspace
// that owns the account. Without it, a private Google account that was once
// opened with a company address would keep working after the person leaves.
export function checkClaims(claims: Record<string, unknown>): GooglePerson {
	const ours = signInDomain();
	if (!ours) throw new SignInRefused("refused", "SIGN_IN_DOMAIN is not set");
	const { sub, email, name, picture } = claims;
	if (typeof sub !== "string" || !sub || typeof email !== "string") {
		throw new SignInRefused("refused", "The ID token has no account");
	}
	const address = email.toLowerCase();
	const [local, domain, ...rest] = address.split("@");
	if (
		rest.length > 0 ||
		domain !== ours ||
		!/^[a-z0-9._%+'-]+$/.test(local ?? "")
	) {
		throw new SignInRefused("other_domain", "The address is not ours");
	}
	if (claims.email_verified !== true) {
		throw new SignInRefused("unverified", "The address is not verified");
	}
	if (claims.hd !== ours) {
		throw new SignInRefused("other_domain", "The account is not a Workspace");
	}
	return {
		sub,
		email: address,
		name:
			(typeof name === "string" && name.trim().slice(0, 100)) || (local ?? ""),
		pictureUrl:
			typeof picture === "string" && picture.startsWith("https://")
				? picture
				: null,
	};
}

export async function finishSignIn(
	provider: Provider,
	attempt: SignInAttempt,
	code: string,
) {
	const idToken = await exchangeCode(provider, code, attempt.verifier);
	const { payload } = await jwtVerify(idToken, keySet(provider.keysUrl), {
		issuer: provider.issuers,
		audience: provider.clientId,
		algorithms: ["RS256"],
		requiredClaims: ["exp", "iat", "sub", "nonce"],
		maxTokenAge: "10 minutes",
		clockTolerance: 30,
	}).catch((error) => {
		if (error instanceof errors.JOSEError) {
			throw new SignInRefused("refused", `ID token: ${error.code}`);
		}
		throw new SignInRefused("unavailable", "Google's keys did not load");
	});
	if (payload.nonce !== attempt.nonce) {
		throw new SignInRefused("refused", "The nonce does not match");
	}
	if (payload.azp !== undefined && payload.azp !== provider.clientId) {
		throw new SignInRefused("refused", "The ID token is for another app");
	}
	if (Array.isArray(payload.aud) && payload.aud.length > 1) {
		throw new SignInRefused("refused", "The ID token names several apps");
	}
	return checkClaims(payload);
}
