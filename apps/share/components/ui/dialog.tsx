"use client";

import * as Primitive from "@radix-ui/react-dialog";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { Icon } from "./icon";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

export const overlayMotion =
	"fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150";

export const panelMotion =
	"fixed top-1/2 left-1/2 z-50 w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 border-[0.5px] border-border-content bg-popover text-foreground outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-150";

export function DialogContent({
	className,
	children,
	showClose = false,
	...props
}: ComponentProps<typeof Primitive.Content> & { showClose?: boolean }) {
	return (
		<Primitive.Portal>
			<Primitive.Overlay className={overlayMotion} />
			<Primitive.Content
				className={cn(
					panelMotion,
					"flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto rounded-[20px] p-4 shadow-popover sm:max-w-120 dark:bg-card",
					className,
				)}
				{...props}
			>
				{children}
				{showClose && (
					<Button
						variant="icon"
						size="icon-sm"
						className="absolute top-3 right-3"
						asChild
					>
						<Primitive.Close aria-label="Close">
							<Icon name="close" />
						</Primitive.Close>
					</Button>
				)}
			</Primitive.Content>
		</Primitive.Portal>
	);
}

export function DialogTitle({
	className,
	...props
}: ComponentProps<typeof Primitive.Title>) {
	return (
		<Primitive.Title
			className={cn(
				"text-base font-medium text-foreground wrap-anywhere",
				className,
			)}
			{...props}
		/>
	);
}

export function DialogDescription({
	className,
	...props
}: ComponentProps<typeof Primitive.Description>) {
	return (
		<Primitive.Description
			className={cn("text-base font-medium text-muted-foreground", className)}
			{...props}
		/>
	);
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn("mt-4 flex items-center justify-end gap-3", className)}
			{...props}
		/>
	);
}
