"use client";

import { renameVideoTo } from "@/app/library/actions";
import { FormDialog } from "@/components/ui/form-dialog";
import ui from "@/components/ui/ui.module.css";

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
			<label className={ui.label}>
				Title
				<input
					name="title"
					className={ui.input}
					defaultValue={title}
					maxLength={200}
					autoComplete="off"
					onFocus={(event) => event.currentTarget.select()}
					required
				/>
			</label>
		</FormDialog>
	);
}
