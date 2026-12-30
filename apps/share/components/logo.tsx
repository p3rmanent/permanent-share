export function LogoMark({ size = 24 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={(size * 5) / 10.68}
			viewBox="0 0 10.68 5"
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M2 0h1v1h1v1h1v1H4v1H3v1H2V4H1V3H0V2h1V1h1z" />
			<path
				opacity=".5"
				d="M1 0h1v1H1zM3 0h1v1H3zM0 1h1v1H0zM4 1h1v1H4zM0 3h1v1H0zM4 3h1v1H4zM1 4h1v1H1zM3 4h1v1H3z"
			/>
			<circle cx="8.18" cy="2.5" r="2.5" />
		</svg>
	);
}
