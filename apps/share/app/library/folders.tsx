"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Icon } from "@/components/ui/icon";
import { Field, Input } from "@/components/ui/input";
import { Menu, MenuItem } from "@/components/ui/menu";
import type { Folder } from "@/lib/library";
import { addFolder, removeFolder, renameFolderTo } from "./actions";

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
			<Button variant="tertiary" size="lg" onClick={() => setOpen(true)}>
				<Icon name="plus" />
				New folder
			</Button>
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
	const menu = useRef<HTMLSpanElement>(null);
	const close = () => {
		setOpen(null);
		menu.current?.querySelector("button")?.focus();
	};
	return (
		<>
			<span ref={menu} className="flex">
				<Menu
					label={`More for the folder ${folder.name}`}
					align="start"
					trigger={
						<Button variant="icon" size="icon-lg">
							<Icon name="more" />
						</Button>
					}
				>
					<MenuItem onSelect={() => setOpen("rename")}>Rename folder</MenuItem>
					<MenuItem danger onSelect={() => setOpen("delete")}>
						Delete folder
					</MenuItem>
				</Menu>
			</span>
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
		</>
	);
}
