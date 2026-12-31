import "server-only";
import { brand } from "@/lib/brand";
import { googleEndpoints, type Provider, signInDomain } from "@/lib/google";

export const GOOGLE_COOKIE =
	process.env.NODE_ENV === "production" ? "__Host-ps_google" : "ps_google";

export function googleProvider(): Provider | null {
	const clientId = process.env.GOOGLE_CLIENT_ID;
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
	if (!clientId || !clientSecret || !signInDomain()) return null;
	const fake =
		process.env.NODE_ENV !== "production" && process.env.GOOGLE_FAKE_ISSUER;
	return {
		...(fake
			? {
					issuers: [fake],
					authorizeUrl: `${fake}/authorize`,
					tokenUrl: `${fake}/token`,
					keysUrl: `${fake}/keys`,
				}
			: googleEndpoints),
		clientId,
		clientSecret,
		redirectUri: new URL("/api/auth/callback/google", brand.origin).toString(),
	};
}
