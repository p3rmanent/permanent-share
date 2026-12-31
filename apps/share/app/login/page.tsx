import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { currentUser } from "@/lib/auth";
import { brand } from "@/lib/brand";
import { signInDomain } from "@/lib/google";
import { googleProvider } from "@/lib/google-provider";
import { safeNext } from "@/lib/next-path";
import { SignInCard } from "./card";
import { RememberReturn } from "./remember-return";

export const metadata = { title: "Sign in" };

const problems = (): Record<string, string> => ({
	cancelled: "Sign-in was cancelled.",
	expired: "This sign-in took too long or was already used. Start again.",
	refused: "Google's answer could not be checked. Start again.",
	other_domain: `Use your ${signInDomain()} account. Other accounts can't sign in.`,
	unverified: "Google has not verified this address yet.",
	unavailable: "Google can't be reached right now. Try again in a moment.",
	too_many: "Too many tries. Wait ten minutes and start again.",
	blocked: "This account no longer has access.",
	other_account:
		"This address belongs to a different Google account here. Ask the person who runs Permanent Share.",
});

export default async function Login({
	searchParams,
}: {
	searchParams: Promise<{ next?: string | string[]; error?: string }>;
}) {
	const search = await searchParams;
	const next = safeNext([search.next].flat()[0]);
	if (await currentUser()) redirect(next);
	const known = problems();
	const problem =
		search.error && Object.hasOwn(known, search.error)
			? known[search.error]
			: null;
	const connecting = next.startsWith("/connect?");
	const google = googleProvider();
	return (
		<SignInCard
			title={connecting ? "Sign in to connect your Mac" : "Sign in"}
			problem={problem}
			action={
				google && (
					<Button variant="tertiary" size="lg" asChild>
						<a href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
							Continue with Google
						</a>
					</Button>
				)
			}
		>
			{google ? (
				<p>
					{brand.name} is for people at {brand.company}, with your{" "}
					{signInDomain()} account.
				</p>
			) : (
				<>
					<p>
						You sign in with a private link. Ask the person who runs{" "}
						{brand.name} for one, then open it in this browser.
						{connecting && " Then click Sign in again in the Mac app."}
					</p>
					<p>
						Each link works once and expires after a while. If yours no longer
						works, ask for a new one.
					</p>
					{!connecting && <RememberReturn path={next} />}
				</>
			)}
		</SignInCard>
	);
}
