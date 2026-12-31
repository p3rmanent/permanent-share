"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/app/settings/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { type Account, useViewer } from "@/lib/viewer";

const pages = [
	["/people/me", "My videos"],
	["/library", "Library"],
	["/settings", "Settings"],
] as const;

export function AccountMenu({ account }: { account: Account }) {
	const [pending, start] = useTransition();
	return (
		<Menu
			label={`Account of ${account.name}`}
			className="min-w-56"
			trigger={
				<Button
					variant="quaternary"
					size="lg"
					className="rounded-2xl px-2 text-foreground data-[state=open]:bg-hover md:pr-3 pointer-coarse:px-3"
				>
					<Avatar name={account.name} pictureUrl={account.pictureUrl} you />
					<span className="max-w-40 truncate max-md:hidden">
						{account.name}
					</span>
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
			className="font-medium text-muted-foreground no-underline transition-colors duration-100 hover:text-foreground"
		>
			Sign in
		</Link>
	);
}
