import type { ReactNode } from "react";

export function EmptyState({
	title,
	children,
	action,
}: {
	title: ReactNode;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<div className="flex min-h-78 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-20">
			<div className="flex max-w-prose flex-col items-center gap-0.5 text-center font-medium">
				<h2 className="text-foreground wrap-anywhere">{title}</h2>
				{children && <p className="text-muted-foreground">{children}</p>}
			</div>
			{action}
		</div>
	);
}
