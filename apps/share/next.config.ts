import type { NextConfig } from "next";

const privatePages = [
	"/library/:path*",
	"/people/:path*",
	"/settings",
	"/login",
	"/welcome",
	"/connect",
];

const nextConfig: NextConfig = {
	serverExternalPackages: ["ffmpeg-static"],
	outputFileTracingIncludes: {
		"/api/library/videos/\\[id\\]/trim": ["./node_modules/ffmpeg-static/**/*"],
	},
	logging: { serverFunctions: false },
	headers: async () => [
		{
			source: "/:path*",
			headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
		},
		...privatePages.map((source) => ({
			source,
			headers: [
				{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
				{ key: "X-Frame-Options", value: "DENY" },
				{ key: "Referrer-Policy", value: "same-origin" },
			],
		})),
	],
};

export default nextConfig;
