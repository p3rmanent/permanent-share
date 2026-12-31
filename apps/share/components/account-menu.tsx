"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/app/settings/actions";
import { Avatar } from "@/components/ui/avatar";
import { Menu } from "@/components/ui/menu";
import ui from "@/components/ui/ui.module.css";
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
			icon={<Avatar name={account.name} pictureUrl={account.pictureUrl} you />}
		>
			<p className={styles.who}>
				<strong>{account.name}</strong>
				{account.email}
			</p>
			{pages.map(([href, label]) => (
				<Link
					key={href}
					href={href}
					prefetch={false}
					role="menuitem"
					className={ui.item}
				>
					{label}
				</Link>
			))}
			<button
				type="button"
				role="menuitem"
				className={ui.item}
				disabled={pending}
				onClick={() => start(signOut)}
			>
				Sign out
			</button>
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
