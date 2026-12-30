"use client";

import "./globals.css";
import ErrorPage from "./error";

export default function GlobalError(props: {
	error: unknown;
	retry: () => void;
}) {
	return (
		<html lang="en">
			<head>
				<meta name="robots" content="noindex, nofollow" />
				<title>Permanent</title>
			</head>
			<body>
				<ErrorPage {...props} />
			</body>
		</html>
	);
}
