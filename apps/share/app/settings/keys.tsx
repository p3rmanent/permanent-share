"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, Input } from "@/components/ui/input";
import { SectionHeader, SettingsRow } from "@/components/ui/settings-row";
import { shortDate } from "@/lib/format";
import type { AccessKey } from "@/lib/library";
import { createKey, revokeKey } from "./actions";

export function Keys({ keys }: { keys: AccessKey[] }) {
	const created = useRef<string | null>(null);
	const [creating, setCreating] = useState(false);
	const [token, setToken] = useState<string | null>(null);
	const [revoking, setRevoking] = useState<AccessKey | null>(null);
	return (
		<>
			<SectionHeader title="Access keys">
				A key lets a coding agent or a script share videos as you. Only you see
				your keys.
			</SectionHeader>
			{keys.map((key) => (
				<SettingsRow
					key={key.id}
					label={key.label ?? "Key"}
					description={`Created ${shortDate(key.createdAt)}, ${
						key.lastUsedAt
							? `last used ${shortDate(key.lastUsedAt)}`
							: "never used"
					}`}
				>
					<Button
						variant="secondary"
						size="lg"
						aria-label={`Revoke ${key.label ?? "key"}`}
						onClick={() => setRevoking(key)}
					>
						Revoke
					</Button>
				</SettingsRow>
			))}
			<SettingsRow
				label="New key"
				description={
					keys.length === 0
						? "You have no keys yet"
						: "Use a separate key for each tool"
				}
			>
				<Button variant="secondary" size="lg" onClick={() => setCreating(true)}>
					Create key
				</Button>
			</SettingsRow>
			{creating && (
				<FormDialog
					title="New access key"
					submit="Create key"
					onSubmit={async (data) => {
						const result = await createKey(String(data.get("label") ?? ""));
						created.current = result.token ?? null;
						return result;
					}}
					onClose={() => {
						setCreating(false);
						setToken(created.current);
						created.current = null;
					}}
				>
					<Field label="Name">
						<Input
							name="label"
							placeholder="What will use it, such as Claude Code"
							maxLength={60}
							autoComplete="off"
							required
						/>
					</Field>
				</FormDialog>
			)}
			<Dialog
				open={token !== null}
				onOpenChange={(open) => !open && setToken(null)}
			>
				<DialogContent onInteractOutside={(event) => event.preventDefault()}>
					<DialogTitle>Copy this key now</DialogTitle>
					<DialogDescription>It is not shown again.</DialogDescription>
					<code className="rounded-sm bg-input px-2 py-2 wrap-anywhere">
						{token}
					</code>
					<DialogFooter>
						<DialogClose asChild>
							<Button variant="quaternary" size="lg">
								Done
							</Button>
						</DialogClose>
						<CopyButton text={token ?? ""} label="Copy key" variant="primary" />
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{revoking && (
				<FormDialog
					title={`Revoke “${revoking.label ?? "key"}”?`}
					submit="Revoke"
					danger
					onSubmit={() => revokeKey(revoking.id)}
					onClose={() => setRevoking(null)}
				>
					<p className="font-medium text-muted-foreground">
						Whatever uses this key is signed out at once. Its videos stay.
					</p>
				</FormDialog>
			)}
		</>
	);
}
