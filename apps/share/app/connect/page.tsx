import { redirect } from "next/navigation";
import { createSession, currentUser } from "@/lib/auth";
import { desktopCallback, parseDesktopRequest } from "@/lib/desktop-session";

export const metadata = { title: "Connect the Mac app" };

export default async function Connect({
	searchParams,
}: {
	searchParams: Promise<{ port?: string; state?: string }>;
}) {
	const { port, state } = await searchParams;
	const query = new URLSearchParams({ state: state ?? "" });
	if (port) query.set("port", port);
	const desktop = parseDesktopRequest(query);
	const user = await currentUser();
	if (!user) redirect(`/login?next=${encodeURIComponent(`/connect?${query}`)}`);
	if (!desktop) {
		return (
			<main>
				<p>This link is not complete. Start again in the Mac app.</p>
			</main>
		);
	}

	async function connect() {
		"use server";
		const person = await currentUser();
		if (!person || !desktop) redirect("/login");
		const token = await createSession(person.id, "app", "Mac app");
		redirect(desktopCallback(desktop, token, person.id));
	}

	return (
		<main>
			<h1>Connect the Mac app</h1>
			<p>
				The Permanent Share app on this Mac will be signed in as {user.email}.
			</p>
			<form action={connect}>
				<button type="submit">Connect</button>
			</form>
		</main>
	);
}
