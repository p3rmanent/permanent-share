import type { ReactNode } from "react";
import { LogoMark } from "@/components/logo";

export function SignInCard({
	title,
	problem,
	children,
	action,
}: {
	title: string;
	problem?: string | null;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<main className="grid min-h-dvh place-items-center bg-background p-4">
			<div className="flex w-full max-w-110 flex-col items-center gap-9 rounded-2xl border-[0.5px] border-border-content bg-popover px-6 py-15 text-center shadow-popover md:px-9 dark:bg-card">
				<LogoMark size={40} />
				<div className="flex flex-col items-center gap-3 font-medium text-balance text-muted-foreground wrap-anywhere">
					<h1 className="text-2xl font-medium text-foreground">{title}</h1>
					{problem && (
						<p role="alert" className="text-destructive">
							{problem}
						</p>
					)}
					{children}
				</div>
				{action}
			</div>
		</main>
	);
}
