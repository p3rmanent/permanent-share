import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authorizeUrl } from "@/lib/google";
import { GOOGLE_COOKIE, googleProvider } from "@/lib/google-provider";
import { newToken } from "@/lib/ids";
import { safeNext } from "@/lib/next-path";

export async function GET(request: Request) {
	const next = safeNext(new URL(request.url).searchParams.get("next"));
	const provider = googleProvider();
	if (!provider) redirect(`/login?next=${encodeURIComponent(next)}`);
	const attempt = {
		state: newToken(),
		nonce: newToken(),
		verifier: newToken(),
	};
	(await cookies()).set(
		GOOGLE_COOKIE,
		Buffer.from(JSON.stringify({ ...attempt, next })).toString("base64url"),
		{
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "lax",
			path: "/",
			maxAge: 600,
		},
	);
	redirect(authorizeUrl(provider, attempt));
}
