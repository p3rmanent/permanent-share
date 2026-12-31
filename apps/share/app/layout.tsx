import type { Metadata, Viewport } from "next";
import { brand } from "@/lib/brand";
import { inter } from "@/lib/font";
import "./globals.css";

export const metadata: Metadata = {
	metadataBase: new URL(brand.origin),
	title: { default: brand.name, template: `%s · ${brand.name}` },
	icons: { icon: { url: "/logo.svg", type: "image/svg+xml" } },
	robots: { index: false, follow: false },
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
};

// Runs before the first paint, so a dark page never flashes white.
const applyTheme =
	'try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}';

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en" className={inter.variable} suppressHydrationWarning>
			<head>
				{/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of our own */}
				<script dangerouslySetInnerHTML={{ __html: applyTheme }} />
			</head>
			<body>{children}</body>
		</html>
	);
}
