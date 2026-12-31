import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
	return (
		<div className={cn("animate-skeleton rounded-md", className)} {...props} />
	);
}
