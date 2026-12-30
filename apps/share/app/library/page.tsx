import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const metadata = { title: "Library" };

export default async function Library() {
	if (!(await currentUser())) redirect("/login");
	const videos = await sql<{ id: string; title: string }>`
		SELECT id, title FROM videos WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`;
	return (
		<main>
			<h1>Library</h1>
			<ul>
				{videos.map((video) => (
					<li key={video.id}>
						<Link href={`/${video.id}`}>{video.title}</Link>
					</li>
				))}
			</ul>
		</main>
	);
}
