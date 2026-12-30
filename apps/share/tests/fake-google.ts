import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

export const PEOPLE: Record<string, Record<string, unknown>> = {
	good: {},
	otherDomain: { email: "test-eve@example.com", hd: "example.com" },
	lookAlike: { email: "test-eve@permanent.is.example.com" },
	suffix: { email: "test-eve@notpermanent.is" },
	unicode: { email: "test-eve@pеrmanent.is" },
	doubleAt: { email: "test-eve@example.com@permanent.is" },
	unverified: { email_verified: false },
	unverifiedText: { email_verified: "true" },
	privateAccount: { hd: undefined },
	otherAudience: { aud: "someone-else" },
	severalAudiences: { aud: ["fake-client", "someone-else"] },
	otherApp: { azp: "someone-else" },
	otherIssuer: { iss: "https://accounts.example.com" },
	expired: { iat: 1_700_000_000, exp: 1_700_003_600 },
	otherNonce: { nonce: "not-the-nonce" },
	otherKey: {},
	noSignature: {},
};

type Grant = { person: string; nonce: string; challenge: string; uri: string };

const readBody = async (request: AsyncIterable<Buffer>) => {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk);
	return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
};

export async function startFakeGoogle(port = 0) {
	const real = await generateKeyPair("RS256");
	const wrong = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(real.publicKey)), kid: "one", use: "sig" };
	const grants = new Map<string, Grant>();
	let issuer = "";

	const idToken = async ({ person, nonce }: Grant) => {
		const now = Math.floor(Date.now() / 1000);
		const claims: Record<string, unknown> = {
			iss: issuer,
			aud: "fake-client",
			azp: "fake-client",
			sub: `fake-${person}`,
			email: "test-google@permanent.is",
			email_verified: true,
			hd: "permanent.is",
			name: "Test Google",
			nonce,
			iat: now,
			exp: now + 3600,
			...PEOPLE[person],
		};
		if (person === "noSignature") {
			const part = (value: unknown) =>
				Buffer.from(JSON.stringify(value)).toString("base64url");
			return `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.`;
		}
		return new SignJWT(claims)
			.setProtectedHeader({ alg: "RS256", kid: "one" })
			.sign(person === "otherKey" ? wrong.privateKey : real.privateKey);
	};

	const grant = (value: Grant) => {
		const code = `code-${grants.size}-${value.person}`;
		grants.set(code, value);
		return code;
	};

	const server = createServer(async (request, response) => {
		const url = new URL(request.url ?? "/", issuer);
		if (url.pathname === "/keys") {
			response.setHeader("Content-Type", "application/json");
			response.end(JSON.stringify({ keys: [jwk] }));
		} else if (url.pathname === "/authorize") {
			const uri = url.searchParams.get("redirect_uri") ?? "";
			const links = Object.keys(PEOPLE).map((person) => {
				const back = new URL(uri);
				back.searchParams.set("state", url.searchParams.get("state") ?? "");
				back.searchParams.set(
					"code",
					grant({
						person,
						nonce: url.searchParams.get("nonce") ?? "",
						challenge: url.searchParams.get("code_challenge") ?? "",
						uri,
					}),
				);
				return `<li><a href="${back.toString().replaceAll("&", "&amp;")}">${person}</a></li>`;
			});
			response.setHeader("Content-Type", "text/html; charset=utf-8");
			response.end(`<h1>Fake Google</h1><ul>${links.join("")}</ul>`);
		} else if (url.pathname === "/token") {
			const body = await readBody(request);
			const code = body.get("code") ?? "";
			const found = grants.get(code);
			grants.delete(code);
			const challenge = createHash("sha256")
				.update(body.get("code_verifier") ?? "")
				.digest("base64url");
			const valid =
				found?.challenge === challenge &&
				found.uri === body.get("redirect_uri") &&
				body.get("client_id") === "fake-client" &&
				body.get("client_secret") === "fake-secret";
			response.writeHead(valid ? 200 : 400, {
				"Content-Type": "application/json",
			});
			response.end(
				JSON.stringify(
					valid ? { id_token: await idToken(found) } : { error: "bad_grant" },
				),
			);
		} else {
			response.writeHead(404).end();
		}
	});
	await new Promise<void>((resolve) => server.listen(port, resolve));
	issuer = `http://localhost:${(server.address() as AddressInfo).port}`;
	return {
		issuer,
		grant,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

if (process.argv[1] === import.meta.filename) {
	const { issuer } = await startFakeGoogle(Number(process.argv[2] ?? 4312));
	console.log(`Fake Google on ${issuer}`);
}
