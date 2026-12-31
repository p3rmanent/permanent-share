"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { height } from "@/components/ui/height";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { Term } from "@/lib/library";
import { addWord, removeWord } from "./actions";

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
		<div className="flex flex-col gap-4">
			<form
				ref={form}
				className="flex items-center gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					const term = String(new FormData(event.currentTarget).get("term"));
					run(
						() => addWord(term),
						() => form.current?.reset(),
					);
				}}
			>
				<Input
					name="term"
					className="md:w-60"
					aria-label="New word or name"
					placeholder="New word or name"
					maxLength={50}
					autoComplete="off"
					required
				/>
				<Button type="submit" variant="secondary" disabled={pending}>
					Add
				</Button>
			</form>
			{error && (
				<p role="alert" className="font-medium text-destructive">
					{error}
				</p>
			)}
			{terms.length === 0 ? (
				<p className="font-medium text-muted-foreground">The list is empty.</p>
			) : (
				<ul className="flex flex-wrap gap-2">
					{terms.map(({ id, term }) => (
						<li
							key={id}
							className={cn(
								height.default,
								"inline-flex max-w-full items-center gap-0.5 rounded-full bg-raised pr-0.5 pl-2.5 font-medium shadow-chip pointer-coarse:pr-2",
							)}
						>
							<span className="truncate">{term}</span>
							<Button
								variant="icon"
								size="icon-sm"
								className="before:-inset-1"
								aria-label={`Remove ${term}`}
								disabled={pending}
								onClick={() => run(() => removeWord(id))}
							>
								<Icon name="close" size={16} />
							</Button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
