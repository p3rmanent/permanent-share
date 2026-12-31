"use client";

import { renameVideoTo } from "@/app/library/actions";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, Input } from "@/components/ui/input";

export function RenameDialog({
	id,
	title,
	onClose,
}: {
	id: string;
	title: string;
	onClose: () => void;
}) {
	return (
		<FormDialog
			title="Rename video"
			submit="Save"
			onSubmit={(data) => renameVideoTo(id, String(data.get("title") ?? ""))}
			onClose={onClose}
		>
			<Field label="Title">
				<Input
					name="title"
					defaultValue={title}
					maxLength={200}
					autoComplete="off"
					onFocus={(event) => event.currentTarget.select()}
					required
				/>
			</Field>
		</FormDialog>
	);
}
