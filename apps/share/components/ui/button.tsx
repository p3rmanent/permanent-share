import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { height } from "./height";

export const buttonVariants = cva(
	"inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full text-base font-medium no-underline transition-[background-color,color,transform] duration-100 active:scale-[0.96] disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
	{
		variants: {
			variant: {
				primary:
					"bg-primary-soft text-primary-foreground hover:bg-primary active:bg-primary-pressed disabled:bg-primary-disabled disabled:text-primary-foreground-disabled",
				secondary:
					"bg-secondary text-foreground hover:bg-secondary-hover active:bg-secondary-pressed disabled:text-subtle-foreground",
				tertiary:
					"bg-raised text-foreground shadow-chip hover:bg-raised-hover active:bg-raised-pressed disabled:text-subtle-foreground",
				quaternary:
					"text-muted-foreground hover:bg-hover active:bg-pressed disabled:text-subtle-foreground",
				icon: "text-muted-foreground hover:text-foreground active:scale-100 disabled:text-subtle-foreground",
				destructive:
					"bg-destructive text-white hover:bg-destructive/90 active:bg-destructive/80 disabled:bg-secondary disabled:text-subtle-foreground",
				link: "text-foreground underline-offset-4 hover:underline disabled:opacity-50",
			},
			size: {
				sm: [height.sm, "gap-1.5 px-1.5 pointer-coarse:px-3"],
				default: [height.default, "gap-1.5 px-2 pointer-coarse:px-3.5"],
				lg: [height.lg, "gap-1.5 px-2.5 pointer-coarse:px-4"],
				"icon-sm": [
					height.sm,
					"aspect-square relative before:absolute before:-inset-2",
				],
				icon: [height.default, "aspect-square"],
				"icon-lg": [height.lg, "aspect-square"],
			},
		},
		defaultVariants: { variant: "primary", size: "default" },
	},
);

export type ButtonProps = ComponentProps<"button"> &
	VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({
	className,
	variant,
	size,
	asChild = false,
	type,
	...props
}: ButtonProps) {
	const Tag = asChild ? Slot : "button";
	return (
		<Tag
			type={asChild ? type : (type ?? "button")}
			className={cn(buttonVariants({ variant, size }), className)}
			{...props}
		/>
	);
}
