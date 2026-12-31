import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import {
	authorizeUrl,
	checkClaims,
	finishSignIn,
	type Provider,
	SignInRefused,
} from "../lib/google.ts";
import { newToken } from "../lib/ids.ts";
import { PEOPLE, startFakeGoogle } from "./fake-google.ts";

let google: Awaited<ReturnType<typeof startFakeGoogle>>;
let provider: Provider;

before(async () => {
	google = await startFakeGoogle();
	provider = {
		issuers: [google.issuer],
		authorizeUrl: `${google.issuer}/authorize`,
		tokenUrl: `${google.issuer}/token`,
		keysUrl: `${google.issuer}/keys`,
		clientId: "fake-client",
		clientSecret: "fake-secret",
		redirectUri: "http://localhost/api/auth/callback/google",
	};
});

after(() => google.close());

function begin(person: string) {
	const attempt = {
		state: newToken(),
		nonce: newToken(),
		verifier: newToken(),
	};
	const code = google.grant({
		person,
		nonce: attempt.nonce,
		challenge: createHash("sha256")
			.update(attempt.verifier)
			.digest("base64url"),
		uri: provider.redirectUri,
	});
	return { attempt, code };
}

const refusedFor = (reason: string) => (error: unknown) => {
	assert.ok(error instanceof SignInRefused, String(error));
	assert.equal(error.reason, reason, error.message);
	return true;
};

process.env.SIGN_IN_DOMAIN = "example.org";

test("without a sign-in domain nobody gets in", () => {
	const claims = {
		sub: "one",
		email: "test-google@example.org",
		email_verified: true,
		hd: "example.org",
	};
	assert.equal(checkClaims(claims).email, claims.email);
	for (const domain of [undefined, "", " "]) {
		if (domain === undefined) delete process.env.SIGN_IN_DOMAIN;
		else process.env.SIGN_IN_DOMAIN = domain;
		assert.throws(() => checkClaims(claims), SignInRefused);
		assert.throws(
			() => checkClaims({ ...claims, email: "eve@", hd: undefined }),
			SignInRefused,
		);
	}
	process.env.SIGN_IN_DOMAIN = "example.org";
});

test("a company account gets in", async () => {
	const { attempt, code } = begin("good");
	const person = await finishSignIn(provider, attempt, code);
	assert.equal(person.email, "test-google@example.org");
	assert.equal(person.sub, "fake-good");
});

const REASONS: Record<string, string> = {
	otherDomain: "other_domain",
	lookAlike: "other_domain",
	suffix: "other_domain",
	unicode: "other_domain",
	doubleAt: "other_domain",
	privateAccount: "other_domain",
	unverified: "unverified",
	unverifiedText: "unverified",
};

for (const person of Object.keys(PEOPLE).filter((name) => name !== "good")) {
	test(`${person} is refused`, async () => {
		const { attempt, code } = begin(person);
		await assert.rejects(
			finishSignIn(provider, attempt, code),
			refusedFor(REASONS[person] ?? "refused"),
		);
	});
}

test("a code works once and only with its own verifier", async () => {
	const first = begin("good");
	await finishSignIn(provider, first.attempt, first.code);
	await assert.rejects(
		finishSignIn(provider, first.attempt, first.code),
		refusedFor("refused"),
	);
	const second = begin("good");
	await assert.rejects(
		finishSignIn(
			provider,
			{ ...second.attempt, verifier: newToken() },
			second.code,
		),
		refusedFor("refused"),
	);
});

test("the request to Google carries PKCE, state and nonce, not the verifier", () => {
	const { attempt } = begin("good");
	const url = new URL(authorizeUrl(provider, attempt));
	assert.equal(url.searchParams.get("state"), attempt.state);
	assert.equal(url.searchParams.get("nonce"), attempt.nonce);
	assert.equal(url.searchParams.get("code_challenge_method"), "S256");
	assert.ok(!url.href.includes(attempt.verifier));
});
