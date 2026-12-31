"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/app/settings/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { type Account, useViewer } from "@/lib/viewer";
import styles from "./account-menu.module.css";

const pages = [
	["/people/me", "My videos"],
	["/library", "Library"],
	["/settings", "Settings"],
] as const;

export function AccountMenu({ account }: { account: Account }) {
	const [pending, start] = useTransition();
	return (
		<Menu
			label="Account"
			className="min-w-56"
			trigger={
				<Button variant="icon" size="icon-lg">
					<Avatar name={account.name} pictureUrl={account.pictureUrl} you />
				</Button>
			}
		>
			<MenuLabel className="max-w-64 wrap-anywhere">
				{account.name}
				<span className="block text-muted-foreground">{account.email}</span>
			</MenuLabel>
			<MenuSeparator />
			{pages.map(([href, label]) => (
				<MenuItem key={href} asChild>
					<Link href={href} prefetch={false}>
						{label}
					</Link>
				</MenuItem>
			))}
			<MenuItem disabled={pending} onSelect={() => start(signOut)}>
				Sign out
			</MenuItem>
		</Menu>
	);
}

export function ViewerAccount() {
	const viewer = useViewer();
	const path = usePathname();
	if (!viewer) return null;
	if (viewer.signedIn) return <AccountMenu account={viewer} />;
	return (
		<Link
			href={`/login?next=${encodeURIComponent(path)}`}
			prefetch={false}
			className={styles.signIn}
		>
			Sign in
		</Link>
	);
}
