import { redirect } from "next/navigation";
import { LogoMark } from "@/components/logo";
import ui from "@/components/ui/ui.module.css";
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
			<main className={ui.panel}>
				<LogoMark size={40} />
				<h1>This link is not complete</h1>
				<p className={ui.muted}>Click Sign in again in the Mac app.</p>
			</main>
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
		<main className={ui.panel}>
			<LogoMark size={40} />
			<h1>Connect the Mac app</h1>
			<p className={ui.muted}>
				The Permanent Share app on this Mac will record and share videos as{" "}
				{user.email}. Continue only if you just clicked Sign in in the app.
			</p>
			<form action={connect}>
				<button type="submit" className={ui.primary}>
					Connect
				</button>
			</form>
		</main>
	);
}
