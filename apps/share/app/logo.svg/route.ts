import { brand } from "@/lib/brand";

export const dynamic = "force-static";

export function GET() {
	const { width, height, shapes } = brand.logo;
	const scale = 10.68 / Math.max(width, height);
	const x = (16 - width * scale) / 2;
	const y = (16 - height * scale) / 2;
	return new Response(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3.6" fill="#141414"/><g fill="#fff" transform="translate(${x} ${y}) scale(${scale})">${shapes}</g></svg>`,
		{ headers: { "Content-Type": "image/svg+xml" } },
	);
}
