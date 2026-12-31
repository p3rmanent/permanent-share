import { SiteHeader } from "@/components/site-header";
import { pageUser } from "@/lib/page-user";
import styles from "./library.module.css";
import { address, readFilter, type Search, VideoList } from "./video-list";

export const metadata = { title: "Library" };

export default async function Library({
	searchParams,
}: {
	searchParams: Search;
}) {
	const filter = readFilter(await searchParams);
	const user = await pageUser(address("/library", filter));
	return (
		<>
			<SiteHeader user={user} current="library" />
			<main className={styles.main}>
				<VideoList path="/library" filter={filter} userId={user.id} />
			</main>
		</>
	);
}
