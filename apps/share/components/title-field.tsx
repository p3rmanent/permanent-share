"use client";

import { useEffect, useRef, useState } from "react";
import { renameVideoTo } from "@/app/library/actions";
import styles from "./title-field.module.css";

const SAVE_AFTER = 700;

const NOTES = {
	saving: "Saving…",
	saved: "Saved",
	failed: "Not saved. Check the connection and try again.",
};

export function TitleField({
	id,
	title,
	editable,
	onRenamed,
	onNote,
}: {
	id: string;
	title: string;
	editable: boolean;
	onRenamed: (title: string) => void;
	onNote: (note: string | null) => void;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const saved = useRef(title);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const text = draft ?? title;

	useEffect(() => () => clearTimeout(timer.current), []);

	const save = async (value: string) => {
		clearTimeout(timer.current);
		const name = value.trim();
		if (!name || name === saved.current) return;
		const before = saved.current;
		saved.current = name;
		onNote(NOTES.saving);
		const result = await renameVideoTo(id, name).catch(() => ({
			error: NOTES.failed,
		}));
		if (saved.current !== name) return;
		if (result.error) {
			saved.current = before;
			onNote(result.error);
			return;
		}
		onRenamed(name);
		onNote(NOTES.saved);
	};

	const change = (value: string) => {
		const line = value.replace(/\s*\n\s*/g, " ");
		setDraft(line);
		onNote(null);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => save(line), SAVE_AFTER);
	};

	if (!editable) {
		return (
			<h1 className={styles.title}>
				<span>{title}</span>
			</h1>
		);
	}

	return (
		<h1 className={styles.title} data-editable="">
			<span aria-hidden="true">{text || " "}</span>
			<textarea
				aria-label="Title"
				rows={1}
				maxLength={200}
				autoComplete="off"
				value={text}
				onFocus={() => {
					if (draft !== null) return;
					saved.current = title;
					setDraft(title);
				}}
				onChange={(event) => change(event.target.value)}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.key === "Enter" || event.key === "Escape") {
						event.preventDefault();
						event.currentTarget.blur();
					}
				}}
				onBlur={() => {
					if (!text.trim() || text === title) setDraft(null);
					save(text);
				}}
			/>
		</h1>
	);
}
