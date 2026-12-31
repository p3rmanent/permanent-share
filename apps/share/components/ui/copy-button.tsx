"use client";

import { useEffect, useState } from "react";
import { Button, type ButtonProps } from "./button";

async function copy(text: string) {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const field = document.createElement("textarea");
		const focused = document.activeElement as HTMLElement | null;
		field.value = text;
		field.readOnly = true;
		field.style.cssText = "position:fixed;opacity:0";
		document.body.append(field);
		field.select();
		const copied = document.execCommand("copy");
		field.remove();
		focused?.focus();
		return copied;
	}
}

export function CopyButton({
	text,
	label,
	describe,
	variant = "tertiary",
	size = "lg",
}: {
	text: string;
	label: string;
	describe?: string;
} & Pick<ButtonProps, "variant" | "size">) {
	const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

	useEffect(() => {
		if (state === "idle") return;
		const timer = setTimeout(() => setState("idle"), 2500);
		return () => clearTimeout(timer);
	}, [state]);

	return (
		<>
			<Button
				variant={variant}
				size={size}
				aria-label={describe}
				onClick={() =>
					copy(text).then((copied) => setState(copied ? "copied" : "failed"))
				}
			>
				{state === "copied"
					? "Copied"
					: state === "failed"
						? "Not copied"
						: label}
			</Button>
			<span className="sr-only" aria-live="polite">
				{state === "copied" ? "Copied" : ""}
			</span>
		</>
	);
}
