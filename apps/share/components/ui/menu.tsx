"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import ui from "./ui.module.css";

const STEPS: Record<string, (index: number, count: number) => number> = {
	ArrowDown: (index, count) => (index + 1) % count,
	ArrowUp: (index, count) => (index - 1 + count) % count,
	Home: () => 0,
	End: (_index, count) => count - 1,
};

export function Menu({
	label,
	icon,
	children,
}: {
	label: string;
	icon?: ReactNode;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const id = useId();

	useEffect(() => {
		if (!open) return;
		root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
		const outside = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, [open]);

	return (
		<div className={ui.menu} ref={root}>
			<button
				ref={button}
				type="button"
				className={ui.icon}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-controls={open ? id : undefined}
				aria-label={label}
				onClick={() => setOpen(!open)}
			>
				{icon ?? (
					<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
						<path
							d="M3 8h.01M8 8h.01M13 8h.01"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
						/>
					</svg>
				)}
			</button>
			{open && (
				<div
					id={id}
					role="menu"
					tabIndex={-1}
					aria-label={label}
					className={ui.items}
					onClick={() => {
						setOpen(false);
						button.current?.focus();
					}}
					onKeyDown={(event) => {
						if (event.key === "Escape" || event.key === "Tab") {
							setOpen(false);
							button.current?.focus();
							return;
						}
						const step = STEPS[event.key];
						if (!step) return;
						event.preventDefault();
						const items = [
							...event.currentTarget.querySelectorAll<HTMLElement>(
								"[role=menuitem]",
							),
						];
						const index = items.indexOf(document.activeElement as HTMLElement);
						items[step(index, items.length)]?.focus();
					}}
				>
					{children}
				</div>
			)}
		</div>
	);
}
