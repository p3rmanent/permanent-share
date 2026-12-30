"use client";

import { useRef, useState, useTransition } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { FormDialog } from "@/components/ui/form-dialog";
import ui from "@/components/ui/ui.module.css";
import { shortDate } from "@/lib/format";
import type { AccessKey } from "@/lib/library";
import { createKey, revokeKey } from "./actions";
import styles from "./settings.module.css";

export function Keys({ keys }: { keys: AccessKey[] }) {
	const form = useRef<HTMLFormElement>(null);
	const [token, setToken] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [revoking, setRevoking] = useState<AccessKey | null>(null);
	const [pending, start] = useTransition();
	return (
		<>
			<form
				ref={form}
				className={styles.row}
				onSubmit={(event) => {
					event.preventDefault();
					const label = String(new FormData(event.currentTarget).get("label"));
					start(async () => {
						const result = await createKey(label).catch(
							(): Awaited<ReturnType<typeof createKey>> => ({
								error: "This did not work. Try again.",
							}),
						);
						setError(result.error ?? null);
						setToken(result.token ?? null);
						if (result.token) form.current?.reset();
					});
				}}
			>
				<input
					name="label"
					className={ui.input}
					aria-label="Name of the new key"
					placeholder="What will use it, such as Claude Code"
					maxLength={60}
					autoComplete="off"
					required
				/>
				<button type="submit" className={ui.button} disabled={pending}>
					Create key
				</button>
			</form>
			{error && (
				<p role="alert" className={ui.error}>
					{error}
				</p>
			)}
			{token && (
				<div className={styles.token} aria-live="polite">
					<p>Copy this key now. It is not shown again.</p>
					<code>{token}</code>
					<div className={styles.tokenButtons}>
						<CopyButton text={token} label="Copy key" />
						<button
							type="button"
							className={ui.plain}
							onClick={() => setToken(null)}
						>
							Done
						</button>
					</div>
				</div>
			)}
			{keys.length === 0 ? (
				<p className={ui.muted}>You have no keys.</p>
			) : (
				<ul className={styles.keys}>
					{keys.map((key) => (
						<li key={key.id}>
							<div>
								<strong>{key.label ?? "Key"}</strong>
								<p className={ui.muted}>
									Created {shortDate(key.createdAt)},{" "}
									{key.lastUsedAt
										? `last used ${shortDate(key.lastUsedAt)}`
										: "never used"}
								</p>
							</div>
							<button
								type="button"
								className={ui.danger}
								aria-label={`Revoke ${key.label ?? "key"}`}
								onClick={() => setRevoking(key)}
							>
								Revoke
							</button>
						</li>
					))}
				</ul>
			)}
			{revoking && (
				<FormDialog
					title={`Revoke “${revoking.label ?? "key"}”?`}
					submit="Revoke"
					danger
					onSubmit={() => revokeKey(revoking.id)}
					onClose={() => setRevoking(null)}
				>
					<p className={ui.muted}>
						Whatever uses this key is signed out at once. Its videos stay.
					</p>
				</FormDialog>
			)}
		</>
	);
}
