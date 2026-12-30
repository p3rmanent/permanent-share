import Link from "next/link";
import { signOut } from "@/app/settings/actions";
import { ThemeSwitch } from "@/components/theme-switch";
import styles from "./site-header.module.css";

export function SiteHeader({ current }: { current: "library" | "settings" }) {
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
					href="/settings"
					aria-current={current === "settings" ? "page" : undefined}
				>
					Settings
				</Link>
				<Link href="/download">Mac app</Link>
				<form action={signOut}>
					<button type="submit">Sign out</button>
				</form>
			</nav>
			<ThemeSwitch />
		</header>
	);
}
