import { redirect } from "next/navigation";
import { LogoMark } from "@/components/logo";
import ui from "@/components/ui/ui.module.css";
import { currentUser } from "@/lib/auth";
import { brand } from "@/lib/brand";
import { signInDomain } from "@/lib/google";
import { googleProvider } from "@/lib/google-provider";
import { safeNext } from "@/lib/next-path";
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
	return (
		<main className={ui.panel}>
			<LogoMark size={32} />
			<h1>{connecting ? "Sign in to connect your Mac" : brand.name}</h1>
			{problem && (
				<p role="alert" className={ui.error}>
					{problem}
				</p>
			)}
			{googleProvider() ? (
				<>
					<p className={ui.muted}>
						For people at {brand.company}, with your {signInDomain()} account.
					</p>
					<a
						href={`/api/auth/google?next=${encodeURIComponent(next)}`}
						className={ui.primary}
					>
						Continue with Google
					</a>
				</>
			) : (
				<>
					<p className={ui.muted}>
						You sign in with a private link. Ask the person who runs{" "}
						{brand.name} for one, then open it in this browser.
						{connecting && " Then click Sign in again in the Mac app."}
					</p>
					<p className={ui.muted}>
						Each link works once and expires after a while. If yours no longer
						works, ask for a new one.
					</p>
					{!connecting && <RememberReturn path={next} />}
				</>
			)}
		</main>
	);
}
