"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Person } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import { FolderIcon } from "@/components/ui/folder-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Menu } from "@/components/ui/menu";
import { Status, type StatusKind } from "@/components/ui/status";
import ui from "@/components/ui/ui.module.css";
import { duration, shortDate } from "@/lib/format";
import type { Folder, LibraryVideo } from "@/lib/library";
import { trimMessage } from "@/lib/trim-rules";
import { moveVideoTo, removeVideo, renameVideoTo } from "./actions";
import styles from "./library.module.css";

const NEW_FOLDER = "new";
const LONG_WAIT_MS = 6 * 3600 * 1000;

function statusOf(video: LibraryVideo): {
	kind: StatusKind;
	label: string;
	help?: string;
} {
	switch (video.state) {
		case "processing":
			return { kind: "working", label: "Processing" };
		case "failed":
			return video.error === "upload_expired"
				? { kind: "failed", label: "Never uploaded" }
				: { kind: "failed", label: "Failed" };
		case "waiting":
			return Date.now() - Date.parse(video.createdAt) > LONG_WAIT_MS
				? {
						kind: "failed",
						label: "Not uploaded",
						help: "Open the Mac app that recorded it",
					}
				: { kind: "waiting", label: "Uploading" };
		default:
			return video.trimStatus === "uploading" ||
				video.trimStatus === "processing"
				? { kind: "working", label: "Trimming" }
				: { kind: "ready", label: "Ready" };
	}
}

function trimNote(video: LibraryVideo) {
	switch (video.trimStatus) {
		case "uploading":
			return `Trimming, ${Math.round((video.trimProgress ?? 0) * 100)}%`;
		case "failed":
			return `Not trimmed, the full video still plays. ${trimMessage(video.trimError)}`;
		default:
			return null;
	}
}

function MoveFields({
	video,
	folders,
}: {
	video: LibraryVideo;
	folders: Folder[];
}) {
	const [folder, setFolder] = useState(video.folderId ?? "");
	return (
		<>
			<label className={ui.label}>
				Folder
				<select
					name="folder"
					className={ui.input}
					value={folder}
					onChange={(event) => setFolder(event.target.value)}
				>
					<option value="">No folder</option>
					{folders.map(({ id, name }) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
					<option value={NEW_FOLDER}>New folder…</option>
				</select>
			</label>
			{folder === NEW_FOLDER && (
				<label className={ui.label}>
					Name of the new folder
					<input
						name="name"
						className={ui.input}
						maxLength={80}
						autoComplete="off"
						required
					/>
				</label>
			)}
		</>
	);
}

export function VideoRow({
	video,
	folders,
	userId,
}: {
	video: LibraryVideo;
	folders: Folder[];
	userId: string;
}) {
	const [open, setOpen] = useState<"rename" | "move" | "delete" | null>(null);
	const close = () => setOpen(null);
	const status = statusOf(video);
	const note = trimNote(video);
	const trimming =
		video.trimStatus === "uploading" || video.trimStatus === "processing";
	return (
		<tr>
			<td className={styles.name}>
				<Link
					href={`/${video.id}`}
					prefetch={false}
					className={styles.video}
					title={video.title}
				>
					<span className={styles.poster}>
						{video.posterUrl && (
							<Image src={video.posterUrl} alt="" fill unoptimized />
						)}
					</span>
					<span className={styles.title}>{video.title}</span>
				</Link>
				{video.snippet && <p className={styles.note}>“…{video.snippet}…”</p>}
				{note && (
					<p
						className={styles.note}
						data-failed={video.trimStatus === "failed" ? "" : undefined}
					>
						{note}
					</p>
				)}
			</td>
			<td className={styles.statusCell} title={status.help}>
				<Status kind={status.kind} label={status.label} />
			</td>
			<td className={styles.wide}>
				{video.folderName && (
					<span className={styles.folder}>
						<FolderIcon name={video.folderName} />
						<span className={styles.title}>{video.folderName}</span>
					</span>
				)}
			</td>
			<td className={styles.wide}>
				<Person name={video.ownerName} you={video.ownerId === userId} />
			</td>
			<td className={styles.number}>
				{video.durationSeconds === null ? "—" : duration(video.durationSeconds)}
			</td>
			<td
				className={`${styles.number} ${styles.wide}`}
				suppressHydrationWarning
			>
				{shortDate(video.createdAt)}
			</td>
			<td>
				<div className={styles.actions}>
					<CopyButton
						text={video.url}
						label="Copy link"
						describe={`Copy link to ${video.title}`}
					/>
					<Menu label={`More for ${video.title}`}>
						<button
							type="button"
							role="menuitem"
							className={ui.item}
							onClick={() => setOpen("rename")}
						>
							Rename
						</button>
						<button
							type="button"
							role="menuitem"
							className={ui.item}
							onClick={() => setOpen("move")}
						>
							Move to folder
						</button>
						{video.state === "ready" && (
							<Link
								role="menuitem"
								className={ui.item}
								href={`/library/${video.id}/trim`}
							>
								{trimming ? "See trimming" : "Trim"}
							</Link>
						)}
						<button
							type="button"
							role="menuitem"
							className={ui.itemDanger}
							onClick={() => setOpen("delete")}
						>
							Delete
						</button>
					</Menu>
				</div>
				{open === "rename" && (
					<FormDialog
						title="Rename video"
						submit="Save"
						onSubmit={(data) =>
							renameVideoTo(video.id, String(data.get("title") ?? ""))
						}
						onClose={close}
					>
						<label className={ui.label}>
							Title
							<input
								name="title"
								className={ui.input}
								defaultValue={video.title}
								maxLength={200}
								autoComplete="off"
								required
							/>
						</label>
					</FormDialog>
				)}
				{open === "move" && (
					<FormDialog
						title="Move to folder"
						submit="Move"
						onSubmit={(data) => {
							const folder = String(data.get("folder") ?? "");
							return folder === NEW_FOLDER
								? moveVideoTo(video.id, null, String(data.get("name") ?? ""))
								: moveVideoTo(video.id, folder || null);
						}}
						onClose={close}
					>
						<MoveFields video={video} folders={folders} />
					</FormDialog>
				)}
				{open === "delete" && (
					<FormDialog
						title={`Delete “${video.title}”?`}
						submit="Delete"
						danger
						onSubmit={() => removeVideo(video.id)}
						onClose={close}
					>
						<p className={ui.muted}>
							The link stops working for everyone who has it. This cannot be
							undone.
						</p>
					</FormDialog>
				)}
			</td>
		</tr>
	);
}
