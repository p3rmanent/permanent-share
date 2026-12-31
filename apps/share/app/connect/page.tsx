import { redirect } from "next/navigation";
import { SignInCard } from "@/app/login/card";
import { Button } from "@/components/ui/button";
import { createSession, currentUser } from "@/lib/auth";
import { desktopCallback, parseDesktopRequest } from "@/lib/desktop-session";
import { pageUser } from "@/lib/page-user";

export const metadata = { title: "Connect the Mac app" };

export default async function Connect({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const search = await searchParams;
	const query = new URLSearchParams({ state: String(search.state ?? "") });
	if (search.port) query.set("port", String(search.port));
	const desktop = parseDesktopRequest(query);
	if (!desktop) {
		return (
			<SignInCard title="This link is not complete">
				<p>Click Sign in again in the Mac app.</p>
			</SignInCard>
		);
	}
	const user = await pageUser(`/connect?${query}`);

	async function connect() {
		"use server";
		const person = await currentUser();
		if (!person || !desktop) redirect("/login");
		const token = await createSession(person.id, "app", "Mac app");
		redirect(desktopCallback(desktop, token, person.id));
	}

	return (
		<SignInCard
			title="Connect the Mac app"
			action={
				<form action={connect}>
					<Button type="submit" variant="tertiary" size="lg">
						Connect
					</Button>
				</form>
			}
		>
			<p>
				The Permanent Share app on this Mac will record and share videos as{" "}
				{user.email}. Continue only if you just clicked Sign in in the app.
			</p>
		</SignInCard>
	);
}
