"use client";

import { renameVideoTo } from "@/app/library/actions";
import { FormDialog } from "@/components/ui/form-dialog";
import ui from "@/components/ui/ui.module.css";

export function RenameDialog({
	id,
	title,
	onRenamed,
	onClose,
}: {
	id: string;
	title: string;
	onRenamed?: (title: string) => void;
	onClose: () => void;
}) {
	return (
		<FormDialog
			title="Rename video"
			submit="Save"
			onSubmit={async (data) => {
				const name = String(data.get("title") ?? "").trim();
				const result = await renameVideoTo(id, name);
				if (!result.error) onRenamed?.(name);
				return result;
			}}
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
