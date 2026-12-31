"use client";

import { useState } from "react";
import { saveName } from "@/app/settings/actions";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, Input } from "@/components/ui/input";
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
					<Field label="Name">
						<Input
							name="name"
							defaultValue={name}
							maxLength={100}
							autoComplete="name"
							required
						/>
					</Field>
					<p className="font-medium text-muted-foreground">
						Everyone who opens your videos sees it.
					</p>
				</FormDialog>
			)}
		</>
	);
}
