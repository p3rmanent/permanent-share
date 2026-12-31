"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Button } from "./button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "./dialog";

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
	const [open, setOpen] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent
				role={danger ? "alertdialog" : "dialog"}
				aria-describedby={undefined}
				className={danger ? "sm:max-w-106" : undefined}
				onCloseAutoFocus={onClose}
			>
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						const data = new FormData(event.currentTarget);
						start(async () => {
							const result = await onSubmit(data).catch(() => ({
								error: "This did not work. Check the connection and try again.",
							}));
							if (result.error) setError(result.error);
							else setOpen(false);
						});
					}}
				>
					<div className={danger ? "flex flex-col gap-1" : "contents"}>
						<DialogTitle>{title}</DialogTitle>
						{children}
					</div>
					{error && (
						<p role="alert" className="font-medium text-destructive">
							{error}
						</p>
					)}
					<DialogFooter className={danger ? "mt-0" : undefined}>
						<Button
							variant="quaternary"
							size="lg"
							onClick={() => setOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							variant={danger ? "destructive" : "primary"}
							size="lg"
							disabled={pending}
						>
							{pending ? "One moment…" : submit}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
