"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { SettingsRow } from "@/components/ui/settings-row";
import { SegmentedControl, SegmentedTab } from "@/components/ui/tabs";
import { saveName } from "./actions";

export function NameRow({ name }: { name: string }) {
	const saved = useRef(name);
	const [value, setValue] = useState(name);
	const [error, setError] = useState<string | null>(null);
	const [, start] = useTransition();

	const save = () => {
		const next = value.replace(/\s+/g, " ").trim();
		if (next === saved.current) {
			setValue(next);
			setError(null);
			return;
		}
		const before = saved.current;
		saved.current = next;
		start(async () => {
			const result = await saveName(next).catch(() => ({
				error: "This did not work. Check the connection and try again.",
			}));
			setError(result.error ?? null);
			if (result.error) saved.current = before;
			else setValue(next);
		});
	};

	return (
		<SettingsRow
			label="Display"
			description="Everyone who opens your videos sees this name"
			error={error}
			errorId="name-error"
		>
			<Input
				className="md:w-60"
				aria-label="Display name"
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? "name-error" : undefined}
				autoComplete="name"
				maxLength={100}
				value={value}
				onChange={(event) => setValue(event.target.value)}
				onBlur={save}
				onKeyDown={(event) => {
					if (event.key === "Enter" && !event.nativeEvent.isComposing) {
						event.currentTarget.blur();
					}
				}}
			/>
		</SettingsRow>
	);
}

const themes = [
	["system", "System"],
	["light", "Light"],
	["dark", "Dark"],
] as const;

type Theme = (typeof themes)[number][0];

function readTheme(): Theme {
	try {
		const stored = localStorage.getItem("theme");
		if (stored === "system" || stored === "dark") return stored;
	} catch {}
	return "light";
}

function watchTheme(changed: () => void) {
	const observer = new MutationObserver(changed);
	observer.observe(document.documentElement, {
		attributeFilter: ["data-theme"],
	});
	window.addEventListener("storage", changed);
	return () => {
		observer.disconnect();
		window.removeEventListener("storage", changed);
	};
}

function chooseTheme(theme: Theme) {
	try {
		localStorage.setItem("theme", theme);
	} catch {}
	const dark =
		theme === "dark" ||
		(theme === "system" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches);
	if (dark) document.documentElement.dataset.theme = "dark";
	else delete document.documentElement.dataset.theme;
	window.dispatchEvent(new Event("storage"));
}

export function ThemeRow() {
	const current = useSyncExternalStore<Theme | null>(
		watchTheme,
		readTheme,
		() => null,
	);
	return (
		<SettingsRow
			label="Appearance"
			description="How the site looks in this browser"
		>
			<fieldset aria-label="Appearance" className="w-full md:w-60">
				<SegmentedControl className="flex">
					{themes.map(([theme, label]) => (
						<SegmentedTab
							key={theme}
							selected={theme === current}
							onClick={() => chooseTheme(theme)}
						>
							{label}
						</SegmentedTab>
					))}
				</SegmentedControl>
			</fieldset>
		</SettingsRow>
	);
}
