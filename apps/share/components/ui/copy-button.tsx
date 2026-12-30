"use client";

import { useEffect, useState } from "react";
import ui from "./ui.module.css";

export function CopyButton({
	text,
	label,
	describe,
}: {
	text: string;
	label: string;
	describe?: string;
}) {
	const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

	useEffect(() => {
		if (state === "idle") return;
		const timer = setTimeout(() => setState("idle"), 2500);
		return () => clearTimeout(timer);
	}, [state]);

	return (
		<>
			<button
				type="button"
				className={ui.button}
				aria-label={describe}
				onClick={() =>
					navigator.clipboard.writeText(text).then(
						() => setState("copied"),
						() => setState("failed"),
					)
				}
			>
				{state === "copied"
					? "Copied"
					: state === "failed"
						? "Not copied"
						: label}
			</button>
			<span className={ui.hidden} aria-live="polite">
				{state === "copied" ? "Copied" : ""}
			</span>
		</>
	);
}
