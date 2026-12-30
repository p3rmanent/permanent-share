import type { Metadata, Viewport } from "next";
import { brand } from "@/lib/brand";
import { brandFontFace, brandFontUrl, fallbackFont } from "@/lib/brand-font";
import "./globals.css";

export const metadata: Metadata = {
	metadataBase: new URL(brand.origin),
	title: { default: brand.name, template: `%s · ${brand.name}` },
	robots: { index: false, follow: false },
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	themeColor: "#141414",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en" className={fallbackFont.variable}>
			<body>
				{brandFontUrl && (
					<link
						rel="preload"
						href={brandFontUrl}
						as="font"
						type="font/woff2"
						crossOrigin="anonymous"
					/>
				)}
				{brandFontFace && <style>{brandFontFace}</style>}
				{children}
			</body>
		</html>
	);
}
