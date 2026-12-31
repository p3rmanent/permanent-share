"use client";

import * as Primitive from "@radix-ui/react-dropdown-menu";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { Icon } from "./icon";

export const popoverMotion =
	"z-50 min-w-32 overflow-x-hidden overflow-y-auto rounded-[12px] border-[0.5px] border-border-content bg-popover text-foreground shadow-popover data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2";

export const popoverItem =
	"relative flex h-8 w-full cursor-pointer select-none items-center gap-1.5 rounded-[4px] px-2 text-left text-base font-medium text-foreground no-underline outline-none transition-[background-color,color] duration-100 first:rounded-t-[10px] last:rounded-b-[10px] data-[disabled]:pointer-events-none data-[highlighted]:bg-input data-[disabled]:text-subtle-foreground active:bg-pressed pointer-coarse:h-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

export function Menu({
	label,
	trigger,
	align = "end",
	className,
	children,
}: {
	label: string;
	trigger?: ReactNode;
	align?: "start" | "end";
	className?: string;
	children: ReactNode;
}) {
	return (
		<Primitive.Root modal={false}>
			<Primitive.Trigger asChild aria-label={label}>
				{trigger ?? (
					<Button
						variant="icon"
						size="icon-sm"
						className="data-[state=open]:text-foreground"
					>
						<Icon name="more" />
					</Button>
				)}
			</Primitive.Trigger>
			<Primitive.Portal>
				<Primitive.Content
					align={align}
					sideOffset={8}
					collisionPadding={8}
					className={cn(
						popoverMotion,
						"max-h-(--radix-dropdown-menu-content-available-height) origin-(--radix-dropdown-menu-content-transform-origin) p-1",
						className,
					)}
				>
					{children}
				</Primitive.Content>
			</Primitive.Portal>
		</Primitive.Root>
	);
}

export function MenuItem({
	className,
	danger = false,
	...props
}: ComponentProps<typeof Primitive.Item> & { danger?: boolean }) {
	return (
		<Primitive.Item
			className={cn(
				popoverItem,
				danger &&
					"text-destructive data-[highlighted]:bg-destructive-soft [&_svg]:text-destructive",
				className,
			)}
			{...props}
		/>
	);
}

export function MenuLabel({
	className,
	...props
}: ComponentProps<typeof Primitive.Label>) {
	return (
		<Primitive.Label
			className={cn("px-2 py-1.5 text-base font-medium", className)}
			{...props}
		/>
	);
}

export function MenuSeparator({
	className,
	...props
}: ComponentProps<typeof Primitive.Separator>) {
	return (
		<Primitive.Separator
			className={cn("-mx-1 my-1 h-px bg-border", className)}
			{...props}
		/>
	);
}
