"use client";

import { useRef, useState, useTransition } from "react";
import ui from "@/components/ui/ui.module.css";
import type { Term } from "@/lib/library";
import { addWord, removeWord } from "./actions";
import styles from "./settings.module.css";

export function Words({ terms }: { terms: Term[] }) {
	const form = useRef<HTMLFormElement>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	const run = (work: () => Promise<{ error?: string }>, done?: () => void) =>
		start(async () => {
			const result = await work().catch(() => ({
				error: "This did not work. Try again.",
			}));
			setError(result.error ?? null);
			if (!result.error) done?.();
		});
	return (
		<>
			<form
				ref={form}
				className={styles.row}
				onSubmit={(event) => {
					event.preventDefault();
					const term = String(new FormData(event.currentTarget).get("term"));
					run(
						() => addWord(term),
						() => form.current?.reset(),
					);
				}}
			>
				<input
					name="term"
					className={ui.input}
					aria-label="New word or name"
					placeholder="New word or name"
					maxLength={50}
					autoComplete="off"
					required
				/>
				<button type="submit" className={ui.button} disabled={pending}>
					Add
				</button>
			</form>
			{error && (
				<p role="alert" className={ui.error}>
					{error}
				</p>
			)}
			{terms.length === 0 ? (
				<p className={ui.muted}>The list is empty.</p>
			) : (
				<ul className={styles.words}>
					{terms.map(({ id, term }) => (
						<li key={id}>
							{term}
							<button
								type="button"
								aria-label={`Remove ${term}`}
								disabled={pending}
								onClick={() => run(() => removeWord(id))}
							>
								×
							</button>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
