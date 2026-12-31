import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { ThemeSwitch } from "@/components/theme-switch";
import { NavTab, NavTabs } from "@/components/ui/tabs";
import type { User } from "@/lib/auth";

export function SiteHeader({
	user,
	current,
}: {
	user: User;
	current?: "library" | "mine";
}) {
	const { name, email, pictureUrl } = user;
	return (
		<header className="flex w-full items-center justify-between gap-4 bg-surface pt-7 pr-5 pb-8.5 pl-4 md:pl-9">
			<NavTabs aria-label="Main">
				<NavTab active={current === "library"}>
					<Link href="/library">Library</Link>
				</NavTab>
				<NavTab active={current === "mine"}>
					<Link href="/people/me">My videos</Link>
				</NavTab>
				<NavTab>
					<Link href="/download">Mac app</Link>
				</NavTab>
			</NavTabs>
			<div className="flex items-center gap-1.5">
				<ThemeSwitch />
				<AccountMenu account={{ name, email, pictureUrl }} />
			</div>
		</header>
	);
}
