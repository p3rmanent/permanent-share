import { Inter } from "next/font/google";

export const fallbackFont = Inter({
	subsets: ["latin", "latin-ext"],
	variable: "--font-fallback",
	display: "swap",
});

function fontUrl() {
	const value = process.env.BRAND_FONT_URL;
	if (!value || !URL.canParse(value)) return null;
	const url = new URL(value);
	return url.protocol === "https:" ? url.href : null;
}

export const brandFontUrl = fontUrl();

export const brandFontFace = brandFontUrl
	? `@font-face{font-family:"ABC Camera Plain";src:url("${brandFontUrl}") format("woff2");font-weight:100 900;font-display:swap}`
	: null;
