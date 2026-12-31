"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, Input } from "@/components/ui/input";
import ui from "@/components/ui/ui.module.css";
import type { Folder } from "@/lib/library";
import { addFolder, removeFolder, renameFolderTo } from "./actions";
import styles from "./library.module.css";

const name = (data: FormData) => String(data.get("name") ?? "");

export function NameField({ initial = "" }: { initial?: string }) {
	return (
		<Field label="Name">
			<Input
				name="name"
				defaultValue={initial}
				maxLength={80}
				autoComplete="off"
				required
			/>
		</Field>
	);
}

export function NewFolder() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" className={ui.chip} onClick={() => setOpen(true)}>
				New folder
			</button>
			{open && (
				<FormDialog
					title="New folder"
					submit="Create"
					onSubmit={(data) => addFolder(name(data))}
					onClose={() => setOpen(false)}
				>
					<NameField />
				</FormDialog>
			)}
		</>
	);
}

export function FolderActions({ folder }: { folder: Folder }) {
	const router = useRouter();
	const [open, setOpen] = useState<"rename" | "delete" | null>(null);
	const close = () => setOpen(null);
	return (
		<div className={styles.folderActions}>
			<button
				type="button"
				className={ui.plain}
				onClick={() => setOpen("rename")}
			>
				Rename folder
			</button>
			<button
				type="button"
				className={ui.plain}
				onClick={() => setOpen("delete")}
			>
				Delete folder
			</button>
			{open === "rename" && (
				<FormDialog
					title="Rename folder"
					submit="Save"
					onSubmit={(data) => renameFolderTo(folder.id, name(data))}
					onClose={close}
				>
					<NameField initial={folder.name} />
				</FormDialog>
			)}
			{open === "delete" && (
				<FormDialog
					title={`Delete the folder “${folder.name}”?`}
					submit="Delete folder"
					danger
					onSubmit={async () => {
						const result = await removeFolder(folder.id);
						if (!result.error) router.replace("/library");
						return result;
					}}
					onClose={close}
				>
					<p className="font-medium text-muted-foreground">
						The videos in it stay in the library, without a folder.
					</p>
				</FormDialog>
			)}
		</div>
	);
}
