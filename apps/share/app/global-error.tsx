"use client";

import "./globals.css";
import { brand } from "@/lib/brand";
import ErrorPage from "./error";

export default function GlobalError(props: {
	error: unknown;
	retry: () => void;
}) {
	return (
		<html lang="en">
			<head>
				<meta name="robots" content="noindex, nofollow" />
				<title>{brand.company}</title>
			</head>
			<body>
				<ErrorPage {...props} />
			</body>
		</html>
	);
}
