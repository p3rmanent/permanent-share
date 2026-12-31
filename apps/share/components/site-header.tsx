import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { ThemeSwitch } from "@/components/theme-switch";
import type { User } from "@/lib/auth";
import styles from "./site-header.module.css";

export function SiteHeader({
	user,
	current,
}: {
	user: User;
	current?: "library" | "mine";
}) {
	const { name, email, pictureUrl } = user;
	return (
		<header className={styles.header}>
			<nav aria-label="Main" className={styles.nav}>
				<Link
					href="/library"
					aria-current={current === "library" ? "page" : undefined}
				>
					Library
				</Link>
				<Link
					href="/people/me"
					aria-current={current === "mine" ? "page" : undefined}
				>
					My videos
				</Link>
				<Link href="/download">Mac app</Link>
			</nav>
			<div className={styles.tools}>
				<ThemeSwitch />
				<AccountMenu account={{ name, email, pictureUrl }} />
			</div>
		</header>
	);
}
