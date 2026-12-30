import Link from "next/link";
import { signOut } from "@/app/settings/actions";
import { LogoMark } from "@/components/logo";
import ui from "@/components/ui/ui.module.css";
import { brand } from "@/lib/brand";
import styles from "./site-header.module.css";

export function SiteHeader({ current }: { current: "library" | "settings" }) {
	return (
		<header className={styles.header}>
			<Link href="/library" className={styles.brand}>
				<LogoMark />
				{brand.name}
			</Link>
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
				<form action={signOut}>
					<button type="submit" className={ui.plain}>
						Sign out
					</button>
				</form>
			</nav>
		</header>
	);
}
