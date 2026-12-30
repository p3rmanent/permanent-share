"use client";

import ui from "@/components/ui/ui.module.css";

function change() {
	const root = document.documentElement;
	const dark = root.dataset.theme !== "dark";
	if (dark) root.dataset.theme = "dark";
	else delete root.dataset.theme;
	try {
		localStorage.setItem("theme", dark ? "dark" : "light");
	} catch {}
}

export function ThemeSwitch() {
	return (
		<button
			type="button"
			className={ui.icon}
			aria-label="Switch between light and dark"
			onClick={change}
		>
			<svg
				width="15"
				height="15"
				viewBox="0 0 15 15"
				fill="none"
				aria-hidden="true"
			>
				<path
					d="M13 9.5A6 6 0 1 1 5.5 2a4.5 4.5 0 0 0 7.5 7.5z"
					stroke="currentColor"
					strokeWidth="1.25"
					strokeLinejoin="round"
				/>
			</svg>
		</button>
	);
}
