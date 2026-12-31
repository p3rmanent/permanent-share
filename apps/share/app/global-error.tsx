"use client";

import "./globals.css";
import { useLayoutEffect } from "react";
import { brand } from "@/lib/brand";
import { inter } from "@/lib/font";
import ErrorPage from "./error";

export default function GlobalError(props: {
	error: unknown;
	retry: () => void;
}) {
	useLayoutEffect(() => {
		try {
			const theme = localStorage.getItem("theme");
			const systemIsDark = matchMedia("(prefers-color-scheme: dark)").matches;
			if (theme === "dark" || (theme === "system" && systemIsDark))
				document.documentElement.dataset.theme = "dark";
		} catch {}
	}, []);
	return (
		<html
			lang="en"
			className={inter.variable}
			style={{ fontFamily: "system-ui, sans-serif" }}
		>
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
