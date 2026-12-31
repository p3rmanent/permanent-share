const name = "Permanent Share";

const [
	,
	width = "10",
	height = "10",
	shapes = '<circle cx="5" cy="5" r="5"/>',
] =
	/viewBox="0 0 ([\d.]+) ([\d.]+)"[^>]*>(.*)<\/svg>/s.exec(
		process.env.NEXT_PUBLIC_LOGO_SVG ?? "",
	) ?? [];

export const brand = {
	name,
	company: process.env.NEXT_PUBLIC_COMPANY_NAME || name,
	home: process.env.NEXT_PUBLIC_COMPANY_URL || "/",
	source:
		process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/CapSoftware/Cap",
	origin: process.env.SITE_URL || "http://localhost:3000",
	logo: { width: Number(width), height: Number(height), shapes },
};
