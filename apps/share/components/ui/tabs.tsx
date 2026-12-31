import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { height } from "./height";

export function NavTabs({ className, ...props }: ComponentProps<"nav">) {
	return (
		<nav className={cn("flex h-8 items-center gap-6", className)} {...props} />
	);
}

export function NavTab({
	active = false,
	className,
	...props
}: ComponentProps<typeof Slot> & { active?: boolean }) {
	return (
		<Slot
			aria-current={active ? "page" : undefined}
			className={cn(
				"whitespace-nowrap rounded-md text-base font-medium text-muted-foreground no-underline transition-[color,transform] duration-100 hover:text-foreground active:scale-[0.96] aria-[current]:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

export const chip = cn(
	height.lg,
	"inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-raised px-3 text-base font-medium text-muted-foreground no-underline shadow-chip transition-[background-color,box-shadow,transform] duration-100 hover:bg-raised-hover active:scale-[0.96] active:bg-raised-pressed aria-[current]:text-foreground aria-[current]:shadow-chip-active",
);

export function ChipCount({ children }: { children: ReactNode }) {
	return (
		<span className="text-subtle-foreground tabular-nums">{children}</span>
	);
}

export function SegmentedControl({
	className,
	...props
}: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				height.default,
				"inline-flex items-center rounded-full bg-secondary p-0.5",
				className,
			)}
			{...props}
		/>
	);
}

export function SegmentedTab({
	selected = false,
	className,
	...props
}: ComponentProps<"button"> & { selected?: boolean }) {
	return (
		<button
			type="button"
			aria-pressed={selected}
			className={cn(
				"inline-flex h-full flex-1 items-center justify-center rounded-full px-3 text-base font-medium text-muted-foreground transition-[background-color,box-shadow,transform] duration-100 hover:bg-hover active:scale-[0.96] aria-pressed:bg-raised aria-pressed:text-foreground aria-pressed:shadow-[0_0_2px_0_rgb(0_0_0/0.15),0_1px_3px_0_rgb(0_0_0/0.08)]",
				className,
			)}
			{...props}
		/>
	);
}
