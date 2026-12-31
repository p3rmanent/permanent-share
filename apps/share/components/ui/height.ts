export const height = {
	sm: "h-6 pointer-coarse:h-9",
	default: "h-7 pointer-coarse:h-10",
	lg: "h-8 pointer-coarse:h-11",
} as const;

export type Height = keyof typeof height;
