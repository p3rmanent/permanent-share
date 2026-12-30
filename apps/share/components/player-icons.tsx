const paths = {
	play: "M7 4.6v14.8c0 .8.9 1.3 1.6.9l12-7.4c.6-.4.6-1.3 0-1.7l-12-7.4c-.7-.5-1.6 0-1.6.8Z",
	pause:
		"M7 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 0h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z",
};

const strokes = {
	replay: "M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5",
	sound:
		"M4 9.5v5h3.5L12 18.5v-13L7.500 9.5H4ZM15.5 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11",
	muted:
		"M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4ZM16 9.500l5 5M21 9.500l-5 5",
	captions:
		"M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM10.500 10.500a2 2 0 1 0 0 3M17 10.500a2 2 0 1 0 0 3",
	expand: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5",
	shrink: "M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5",
};

export type IconName = keyof typeof paths | keyof typeof strokes;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
	const solid = name === "play" || name === "pause";
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			aria-hidden="true"
			fill={solid ? "currentColor" : "none"}
			stroke={solid ? "none" : "currentColor"}
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={solid ? paths[name] : strokes[name]} />
		</svg>
	);
}
