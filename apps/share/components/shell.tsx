import type { ReactNode } from "react";
import { ViewerAccount } from "@/components/account-menu";
import { LogoMark } from "@/components/logo";
import { brand } from "@/lib/brand";
import styles from "./shell.module.css";

export function Shell({
	children,
	account = true,
}: {
	children: ReactNode;
	account?: boolean;
}) {
	return (
		<div className={styles.shell}>
			<header className={styles.header}>
				<a href={brand.home} className={styles.brand}>
					<LogoMark size={24} />
					{brand.company.toUpperCase()}
				</a>
				{account && <ViewerAccount />}
			</header>
			{children}
			<footer className={styles.footer}>
				<a href={brand.source}>Source</a>
			</footer>
		</div>
	);
}

export function Notice({
	title,
	children,
	action,
}: {
	title: string;
	children: ReactNode;
	action?: ReactNode;
}) {
	return (
		<main className={styles.notice}>
			<h1>{title}</h1>
			<p>{children}</p>
			{action}
		</main>
	);
}
