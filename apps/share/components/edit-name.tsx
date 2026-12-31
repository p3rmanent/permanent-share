"use client";

import { useState } from "react";
import { saveName } from "@/app/settings/actions";
import { FormDialog } from "@/components/ui/form-dialog";
import ui from "@/components/ui/ui.module.css";

export function EditName({ name }: { name: string }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" className={ui.button} onClick={() => setOpen(true)}>
				Edit name
			</button>
			{open && (
				<FormDialog
					title="Edit your name"
					submit="Save"
					onSubmit={(data) => saveName(String(data.get("name") ?? ""))}
					onClose={() => setOpen(false)}
				>
					<label className={ui.label}>
						Name
						<input
							name="name"
							className={ui.input}
							defaultValue={name}
							maxLength={100}
							autoComplete="name"
							required
						/>
					</label>
					<p className={ui.muted}>Everyone who opens your videos sees it.</p>
				</FormDialog>
			)}
		</>
	);
}
