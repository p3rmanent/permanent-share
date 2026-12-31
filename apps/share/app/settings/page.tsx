import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	SectionHeader,
	Separator,
	SettingsRow,
} from "@/components/ui/settings-row";
import { brand } from "@/lib/brand";
import { listKeys, listTerms } from "@/lib/library";
import { pageUser } from "@/lib/page-user";
import { signOut } from "./actions";
import { Keys } from "./keys";
import { NameRow, ThemeRow } from "./profile";
import { Words } from "./words";

export const metadata = { title: "Settings" };

export default async function Settings() {
	const user = await pageUser("/settings");
	const [keys, terms] = await Promise.all([listKeys(user.id), listTerms()]);
	return (
		<>
			<SiteHeader user={user} />
			<main className="flex max-w-202.5 flex-col gap-9 px-4 pb-20 md:px-9">
				<h1 className="sr-only">Settings</h1>
				<SectionHeader title="General" />
				<NameRow name={user.name} />
				<ThemeRow />
				<Separator />
				<SettingsRow
					label="Account"
					description="The email address you sign in with"
				>
					<Input
						className="md:w-60"
						aria-label="Account email"
						value={user.email}
						disabled
					/>
				</SettingsRow>
				<Separator />
				<SectionHeader title="Word list">
					Names and terms that transcripts should spell correctly. Everyone at{" "}
					{brand.company} shares this list. It applies to new videos.
				</SectionHeader>
				<Words terms={terms} />
				<Separator />
				<Keys keys={keys} />
				<Separator />
				<SettingsRow label="Sign out" description="Leave this browser">
					<form action={signOut}>
						<Button type="submit" variant="secondary" size="lg">
							Sign out
						</Button>
					</form>
				</SettingsRow>
			</main>
		</>
	);
}
