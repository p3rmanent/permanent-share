const COLORS = [
	"#99DDFF",
	"#99CCFF",
	"#99AAFF",
	"#BB99FF",
	"#EE99FF",
	"#FF9999",
	"#FFB399",
	"#FFCC99",
	"#ECEC93",
	"#CCF5A3",
	"#A3F5CC",
	"#A3F5F5",
];

function colorOf(name: string) {
	let hash = 0;
	for (const letter of name) {
		hash = (letter.codePointAt(0) ?? 0) + ((hash << 5) - hash);
	}
	return COLORS[Math.abs(hash) % COLORS.length];
}

export function FolderIcon({ name }: { name: string }) {
	const color = colorOf(name);
	return (
		<svg
			width="20"
			height="20"
			viewBox="0 0 20 20"
			aria-hidden="true"
			className="shrink-0"
		>
			<path
				d="M2 5.5A1.5 1.5 0 0 1 3.5 4H8l2 2h6.5A1.5 1.5 0 0 1 18 7.5V14H2Z"
				fill={color}
			/>
			<path
				d="M2 5.5A1.5 1.5 0 0 1 3.5 4H8l2 2h6.5A1.5 1.5 0 0 1 18 7.5V14H2Z"
				fill="#000"
				fillOpacity="0.2"
			/>
			<rect x="2" y="8" width="16" height="9" rx="1.5" fill={color} />
		</svg>
	);
}
