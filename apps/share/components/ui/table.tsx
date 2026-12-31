import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Table({ className, ...props }: ComponentProps<"table">) {
	return (
		<table
			className={cn(
				"w-full table-fixed border-collapse text-left font-medium",
				className,
			)}
			{...props}
		/>
	);
}

export function HeadCell({
	className,
	children,
	first = false,
	end = false,
	...props
}: ComponentProps<"th"> & { first?: boolean; end?: boolean }) {
	return (
		<th className={cn("h-9 p-0 font-medium", className)} {...props}>
			<div className="flex h-full items-center gap-2 whitespace-nowrap pr-2 text-muted-foreground">
				{!first && <span className="h-5 w-px shrink-0 bg-border-subtle" />}
				{end ? <span className="ml-auto">{children}</span> : children}
			</div>
		</th>
	);
}

export function Row({ className, ...props }: ComponentProps<"tr">) {
	return <tr className={cn("group/row", className)} {...props} />;
}

export function Cell({ className, ...props }: ComponentProps<"td">) {
	return (
		<td
			className={cn(
				"h-9 border-b px-2 py-0 transition-colors group-hover/row:bg-row-hover",
				className,
			)}
			{...props}
		/>
	);
}
