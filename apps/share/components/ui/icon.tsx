import type { SVGProps } from "react";

const PATHS = {
	arrow: "M4 10h12m-4-4 4 4-4 4",
	check: "m5 10.5 3.5 3.5L15 7",
	chevron: "m7 8.5 3 3 3-3",
	close: "m6 6 8 8m0-8-8 8",
	copy: "M8 7.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1ZM5 12.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1",
	folder:
		"M3.5 6.5a2 2 0 0 1 2-2h2l2 2h5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-7Z",
	link: "M8.5 11.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.7.7m1.7 2.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.7-.7",
	more: "M5 10h.01M10 10h.01M15 10h.01",
	person:
		"M10 9.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5ZM4.5 16a5.5 5.5 0 0 1 11 0",
	plus: "M10 4.5v11M4.5 10h11",
	search: "M9 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm3.6-1.4L16 16",
	settings:
		"M4 6.5h6m4 0h2m-12 7h2m4 0h6M12 8.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-4 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
	signOut:
		"M8 4.5H6a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 6 15.5h2m4-2.5 3-3-3-3m3 3H8",
	theme: "M15.5 11.5a6 6 0 1 1-7-7 4.7 4.7 0 0 0 7 7Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
	name,
	size = 20,
	...props
}: { name: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth={name === "more" ? 2 : 1.5}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			{...props}
		>
			<path d={PATHS[name]} />
		</svg>
	);
}
