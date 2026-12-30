import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { claimState, startWebSession, userForGoogle } from "@/lib/auth";
import { finishSignIn, type SignInAttempt, SignInRefused } from "@/lib/google";
import { GOOGLE_COOKIE, googleProvider } from "@/lib/google-provider";
import { hashToken } from "@/lib/ids";
import { safeNext } from "@/lib/next-path";
import { allowed, callerAddress } from "@/lib/rate-limit";

const same = (a: string, b: string) =>
	timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));

function readAttempt(value: string | undefined) {
	try {
		const data = JSON.parse(
			Buffer.from(value ?? "", "base64url").toString("utf8"),
		);
		const texts = [data.state, data.nonce, data.verifier];
		return texts.every((text) => typeof text === "string" && text.length >= 43)
			? (data as SignInAttempt & { next?: string })
			: null;
	} catch {
		return null;
	}
}

async function signIn(request: Request) {
	const query = new URL(request.url).searchParams;
	const jar = await cookies();
	const attempt = readAttempt(jar.get(GOOGLE_COOKIE)?.value);
	jar.set(GOOGLE_COOKIE, "", {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		path: "/",
		maxAge: 0,
	});
	const provider = googleProvider();
	if (!provider) return { error: "unavailable" };
	if (!(await allowed("google", callerAddress(request.headers), 30, 600))) {
		return { error: "too_many" };
	}
	const state = query.get("state");
	if (!attempt || !state || !same(state, attempt.state)) {
		return { error: "expired" };
	}
	if (!(await claimState(state))) return { error: "expired" };
	const code = query.get("code");
	if (!code) return { error: "cancelled" };
	try {
		const person = await finishSignIn(provider, attempt, code);
		const user = await userForGoogle(person);
		if (typeof user === "string") return { error: user };
		await startWebSession(user.id);
		return { next: safeNext(attempt.next) };
	} catch (error) {
		if (!(error instanceof SignInRefused)) throw error;
		console.warn(`Google sign-in refused: ${error.message}`);
		return { error: error.reason };
	}
}

export async function GET(request: Request) {
	const { error, next } = await signIn(request);
	redirect(error ? `/login?error=${error}` : (next ?? "/library"));
}
