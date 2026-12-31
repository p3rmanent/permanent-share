import { EditName } from "@/components/edit-name";
import { SiteHeader } from "@/components/site-header";
import ui from "@/components/ui/ui.module.css";
import { brand } from "@/lib/brand";
import { listKeys, listTerms } from "@/lib/library";
import { pageUser } from "@/lib/page-user";
import { Keys } from "./keys";
import styles from "./settings.module.css";
import { Words } from "./words";

export const metadata = { title: "Settings" };

export default async function Settings() {
	const user = await pageUser("/settings");
	const [keys, terms] = await Promise.all([listKeys(user.id), listTerms()]);
	return (
		<>
			<SiteHeader user={user} />
			<main className={styles.main}>
				<h1>Settings</h1>
				<p className={ui.muted}>
					Signed in as {user.name}, {user.email}
				</p>
				<EditName name={user.name} />
				<section>
					<h2>Word list for transcripts</h2>
					<p className={ui.muted}>
						Names and terms that transcripts should spell correctly. Everyone at
						{brand.company} shares this list. It applies to new videos.
					</p>
					<Words terms={terms} />
				</section>
				<section>
					<h2>Access keys</h2>
					<p className={ui.muted}>
						A key lets a coding agent or a script share videos as you. Only you
						see your keys.
					</p>
					<Keys keys={keys} />
				</section>
			</main>
		</>
	);
}
