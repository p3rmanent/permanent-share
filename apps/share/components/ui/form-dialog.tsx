"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Dialog } from "./dialog";
import ui from "./ui.module.css";

export function FormDialog({
	title,
	submit,
	danger = false,
	onSubmit,
	onClose,
	children,
}: {
	title: string;
	submit: string;
	danger?: boolean;
	onSubmit: (data: FormData) => Promise<{ error?: string }>;
	onClose: () => void;
	children: ReactNode;
}) {
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	return (
		<Dialog title={title} onClose={onClose}>
			<form
				className={ui.form}
				onSubmit={(event) => {
					event.preventDefault();
					const data = new FormData(event.currentTarget);
					start(async () => {
						const result = await onSubmit(data).catch(() => ({
							error: "This did not work. Check the connection and try again.",
						}));
						if (result.error) setError(result.error);
						else onClose();
					});
				}}
			>
				{children}
				{error && (
					<p role="alert" className={ui.error}>
						{error}
					</p>
				)}
				<div className={ui.buttons}>
					<button type="button" className={ui.plain} onClick={onClose}>
						Cancel
					</button>
					<button
						type="submit"
						className={danger ? ui.danger : ui.primary}
						disabled={pending}
					>
						{pending ? "One moment…" : submit}
					</button>
				</div>
			</form>
		</Dialog>
	);
}
