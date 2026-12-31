import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const field =
	"w-full min-w-0 rounded-sm bg-input px-2 text-base font-medium text-foreground caret-info transition-[background-color] duration-100 selection:bg-info/20 placeholder:text-placeholder hover:bg-input-hover focus-visible:bg-input aria-invalid:bg-destructive-muted disabled:pointer-events-none disabled:text-muted-foreground";

export function Input({ className, ...props }: ComponentProps<"input">) {
	return (
		<input
			className={cn(
				field,
				"h-9 py-1 read-only:bg-transparent read-only:text-muted-foreground pointer-coarse:h-11 [&[type=search]::-webkit-search-cancel-button]:appearance-none",
				className,
			)}
			{...props}
		/>
	);
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
	return (
		<textarea
			className={cn(
				field,
				"field-sizing-content min-h-23 resize-none py-2",
				className,
			)}
			{...props}
		/>
	);
}

export function Field({
	label,
	hint,
	children,
	className,
}: {
	label: ReactNode;
	hint?: ReactNode;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("grid gap-0.5", className)}>
			{/* biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as a child */}
			<label className="grid gap-0.5 text-base font-medium text-muted-foreground">
				{label}
				{children}
			</label>
			{hint && <p className="text-muted-foreground">{hint}</p>}
		</div>
	);
}
