import type { ReactNode } from "react";

export function SectionHeader({
	title,
	children,
}: {
	title: ReactNode;
	children?: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-3">
			<h2 className="text-2xl font-medium text-foreground">{title}</h2>
			{children && (
				<p className="font-medium text-muted-foreground">{children}</p>
			)}
		</div>
	);
}

export function SettingsRow({
	label,
	description,
	error,
	errorId,
	children,
}: {
	label: ReactNode;
	description?: ReactNode;
	error?: ReactNode;
	errorId?: string;
	children?: ReactNode;
}) {
	return (
		<div className="flex w-full min-w-0 items-center justify-between gap-6 max-md:flex-col max-md:items-start max-md:gap-3">
			<div className="flex min-w-0 flex-col gap-1 font-medium wrap-anywhere">
				<span className="text-foreground">{label}</span>
				{description && (
					<span className="text-muted-foreground">{description}</span>
				)}
				{error && (
					<span id={errorId} role="alert" className="text-destructive">
						{error}
					</span>
				)}
			</div>
			{children && (
				<div className="flex shrink-0 items-center gap-2 max-md:w-full">
					{children}
				</div>
			)}
		</div>
	);
}

export function Separator() {
	return <hr className="h-px w-full border-0 bg-border" />;
}
