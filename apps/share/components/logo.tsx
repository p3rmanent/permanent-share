import { brand } from "@/lib/brand";

export function LogoMark({ size = 24 }: { size?: number }) {
	const { width, height, shapes } = brand.logo;
	return (
		<svg
			width={size}
			height={(size * height) / width}
			viewBox={`0 0 ${width} ${height}`}
			fill="currentColor"
			aria-hidden="true"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: the logo from our own settings
			dangerouslySetInnerHTML={{ __html: shapes }}
		/>
	);
}
