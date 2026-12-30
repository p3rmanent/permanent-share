import { redirect } from "next/navigation";
import { LogoMark } from "@/components/logo";
import ui from "@/components/ui/ui.module.css";
import { currentUser } from "@/lib/auth";
import { brand } from "@/lib/brand";
import { googleProvider } from "@/lib/google-provider";
import { safeNext } from "@/lib/next-path";

export const metadata = { title: "Sign in" };

const PROBLEMS: Record<string, string> = {
	cancelled: "Sign-in was cancelled.",
	expired: "This sign-in took too long or was already used. Start again.",
	refused: "Google's answer could not be checked. Start again.",
	other_domain: "Use your permanent.is account. Other accounts can't sign in.",
	unverified: "Google has not verified this address yet.",
	unavailable: "Google can't be reached right now. Try again in a moment.",
	too_many: "Too many tries. Wait ten minutes and start again.",
	blocked: "This account no longer has access.",
	other_account:
		"This address belongs to a different Google account here. Ask the person who runs Permanent Share.",
};

export default async function Login({
	searchParams,
}: {
	searchParams: Promise<{ next?: string | string[]; error?: string }>;
}) {
	const search = await searchParams;
	const next = safeNext([search.next].flat()[0]);
	if (await currentUser()) redirect(next);
	const problem =
		search.error && Object.hasOwn(PROBLEMS, search.error)
			? PROBLEMS[search.error]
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
						For people at {brand.company}, with your permanent.is account.
					</p>
					<a
						href={`/api/auth/google?next=${encodeURIComponent(next)}`}
						className={ui.primary}
					>
						Continue with Google
					</a>
				</>
			) : (
				<p className={ui.muted}>
					Open your private sign-in link in this browser.
					{connecting && " Then click Sign in again in the Mac app."}
				</p>
			)}
		</main>
	);
}
