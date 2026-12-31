"use client";

import { useEffect, useRef, useState } from "react";
import { renameVideoTo } from "@/app/library/actions";
import { cn } from "@/lib/cn";

const heading =
	"relative grid w-fit max-w-[min(100%,41ch)] text-2xl font-medium text-foreground";

const layer =
	"col-start-1 row-start-1 min-w-0 whitespace-pre-wrap wrap-anywhere";

const SAVE_AFTER = 700;

const FAILED = "Not saved. Check the connection and try again.";

export function TitleField({
	id,
	title,
	editable,
	onRenamed,
	onProblem,
}: {
	id: string;
	title: string;
	editable: boolean;
	onRenamed: (title: string) => void;
	onProblem: (problem: string | null) => void;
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
		const result = await renameVideoTo(id, name).catch(() => ({
			error: FAILED,
		}));
		if (saved.current !== name) return;
		if (result.error) {
			saved.current = before;
			onProblem(result.error);
			return;
		}
		onProblem(null);
		onRenamed(name);
	};

	const change = (value: string) => {
		const line = value.replace(/\s*\n\s*/g, " ");
		setDraft(line);
		onProblem(null);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => save(line), SAVE_AFTER);
	};

	if (!editable) {
		return (
			<h1 className={heading}>
				<span className={layer}>{title}</span>
			</h1>
		);
	}

	return (
		<h1 className={cn(heading, "min-w-30")}>
			<span aria-hidden="true" className={cn(layer, "invisible pr-0.5")}>
				{text || " "}
			</span>
			<textarea
				aria-label="Title"
				rows={1}
				maxLength={200}
				autoComplete="off"
				value={text}
				className={cn(
					layer,
					"-mx-1.5 -my-1 h-[calc(100%+8px)] w-[calc(100%+12px)] cursor-text resize-none overflow-hidden rounded-md bg-transparent px-1.5 py-1 caret-info outline-none transition-[background-color] duration-100 selection:bg-info/20 hover:bg-input focus:bg-input pointer-coarse:text-2xl!",
				)}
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
