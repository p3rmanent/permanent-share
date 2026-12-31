import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
	extend: { theme: { shadow: ["popover", "chip", "chip-active"] } },
});

export const cn = (...classes: ClassValue[]) => merge(clsx(classes));
