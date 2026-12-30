import { redirect } from "next/navigation";
import { currentUser, safeNext } from "@/lib/auth";
import { brand } from "@/lib/brand";

export const metadata = { title: "Sign in" };

export default async function Login({
	searchParams,
}: {
	searchParams: Promise<{ next?: string }>;
}) {
	const next = safeNext((await searchParams).next);
	if (await currentUser()) redirect(next);
	const google = Boolean(
		process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
	);
	return (
		<main>
			<h1>{brand.name}</h1>
			{google ? (
				<a href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
					Continue with Google
				</a>
			) : (
				<p>Open your private sign-in link in this browser to continue.</p>
			)}
		</main>
	);
}
