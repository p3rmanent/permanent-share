"use client";

import * as Primitive from "@radix-ui/react-select";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { height } from "./height";
import { Icon } from "./icon";
import { popoverItem, popoverMotion } from "./menu";

export function Select({
	className,
	children,
	placeholder,
	"aria-label": label,
	id,
	...props
}: ComponentProps<typeof Primitive.Root> & {
	className?: string;
	placeholder?: string;
	"aria-label"?: string;
	id?: string;
}) {
	return (
		<Primitive.Root {...props}>
			<Primitive.Trigger
				id={id}
				aria-label={label}
				className={cn(
					height.default,
					"focus-field flex w-full items-center justify-between gap-1 rounded-md bg-input px-1.5 text-base font-medium text-foreground transition-[background-color] duration-100 hover:bg-input-hover disabled:text-subtle-foreground data-[placeholder]:text-placeholder pointer-coarse:px-2.5 [&>span]:truncate",
					className,
				)}
			>
				<Primitive.Value placeholder={placeholder} />
				<Primitive.Icon asChild>
					<Icon name="chevron" className="shrink-0 text-muted-foreground" />
				</Primitive.Icon>
			</Primitive.Trigger>
			<Primitive.Portal>
				<Primitive.Content
					position="popper"
					align="start"
					sideOffset={8}
					collisionPadding={8}
					className={cn(
						popoverMotion,
						"max-h-(--radix-select-content-available-height) origin-(--radix-select-content-transform-origin)",
					)}
				>
					<Primitive.Viewport className="min-w-(--radix-select-trigger-width) p-1">
						{children}
					</Primitive.Viewport>
				</Primitive.Content>
			</Primitive.Portal>
		</Primitive.Root>
	);
}

export function SelectItem({
	className,
	children,
	...props
}: ComponentProps<typeof Primitive.Item>) {
	return (
		<Primitive.Item
			className={cn(
				popoverItem,
				"pr-8 data-[state=checked]:bg-info-soft data-[state=checked]:text-info",
				className,
			)}
			{...props}
		>
			<Primitive.ItemText>{children}</Primitive.ItemText>
		</Primitive.Item>
	);
}
