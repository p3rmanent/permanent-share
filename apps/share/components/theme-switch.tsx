"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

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
		<Button
			variant="icon"
			size="icon-lg"
			aria-label="Switch between light and dark"
			onClick={change}
		>
			<Icon name="theme" />
		</Button>
	);
}
