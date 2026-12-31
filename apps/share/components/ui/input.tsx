import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { type Height, height } from "./height";

const field =
	"focus-field w-full min-w-0 rounded-md bg-input px-1.5 text-base font-medium text-foreground caret-info transition-[background-color] duration-100 selection:bg-info/20 placeholder:text-placeholder hover:bg-input-hover focus-visible:bg-input aria-invalid:bg-destructive-muted disabled:pointer-events-none disabled:bg-black/4 disabled:text-muted-foreground dark:disabled:bg-white/4";

export function Input({
	className,
	size = "default",
	...props
}: Omit<ComponentProps<"input">, "size"> & { size?: Height }) {
	return (
		<input
			className={cn(
				field,
				height[size],
				"enabled:read-only:bg-transparent enabled:read-only:text-muted-foreground pointer-coarse:px-2.5 [&[type=search]::-webkit-search-cancel-button]:appearance-none",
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
