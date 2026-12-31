import type { ReactNode } from "react";
import { ViewerAccount } from "@/components/account-menu";
import { LogoMark } from "@/components/logo";
import { EmptyState } from "@/components/ui/empty-state";
import { brand } from "@/lib/brand";

export function Shell({
	children,
	account = true,
}: {
	children: ReactNode;
	account?: boolean;
}) {
	return (
		<div className="flex min-h-dvh flex-col">
			<header className="flex w-full items-center justify-between gap-4 pt-7 pr-5 pb-8.5 pl-4 md:pl-9">
				<a
					href={brand.home}
					className="flex h-8 items-center gap-2.5 font-medium text-foreground no-underline"
				>
					<LogoMark size={24} />
					{brand.company.toUpperCase()}
				</a>
				{account && <ViewerAccount />}
			</header>
			{children}
			<footer className="mt-auto px-4 pt-12 pb-6 font-medium text-muted-foreground md:px-9">
				<a
					href={brand.source}
					className="transition-colors duration-100 hover:text-foreground"
				>
					Source
				</a>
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
		<main className="w-full px-4 md:px-9">
			<EmptyState title={title} action={action}>
				{children}
			</EmptyState>
		</main>
	);
}
