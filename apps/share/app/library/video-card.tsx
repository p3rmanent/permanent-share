"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Menu } from "@/components/ui/menu";
import ui from "@/components/ui/ui.module.css";
import { duration, shortDate } from "@/lib/format";
import type { Folder, LibraryVideo } from "@/lib/library";
import { trimMessage } from "@/lib/trim-rules";
import { moveVideoTo, removeVideo, renameVideoTo } from "./actions";
import styles from "./library.module.css";

const NEW_FOLDER = "new";
const LONG_WAIT_MS = 6 * 3600 * 1000;

function placeholder(video: LibraryVideo) {
	switch (video.state) {
		case "processing":
			return { title: "Processing", text: "Ready in a moment" };
		case "failed":
			return video.error === "upload_expired"
				? { title: "Never uploaded", text: "The recording did not arrive" }
				: { title: "Did not work", text: "This video cannot be played" };
		case "waiting":
			return Date.now() - Date.parse(video.createdAt) > LONG_WAIT_MS
				? {
						title: "Not uploaded yet",
						text: "Open the Mac app that recorded it",
					}
				: { title: "Recording or uploading", text: "Appears here by itself" };
		default:
			return null;
	}
}

function trimNote(video: LibraryVideo) {
	switch (video.trimStatus) {
		case "uploading":
			return `Trimming, ${Math.round((video.trimProgress ?? 0) * 100)}%`;
		case "processing":
			return "Trimming, almost done";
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

export function VideoCard({
	video,
	folders,
}: {
	video: LibraryVideo;
	folders: Folder[];
}) {
	const [open, setOpen] = useState<"rename" | "move" | "delete" | null>(null);
	const close = () => setOpen(null);
	const state = placeholder(video);
	const note = trimNote(video);
	const trimming =
		video.trimStatus === "uploading" || video.trimStatus === "processing";
	return (
		<li className={styles.card}>
			<Link
				href={`/${video.id}`}
				prefetch={false}
				className={styles.poster}
				tabIndex={-1}
				aria-hidden="true"
			>
				{state ? (
					<span className={styles.state}>
						<strong>{state.title}</strong>
						{state.text}
					</span>
				) : (
					video.posterUrl && (
						<Image src={video.posterUrl} alt="" fill unoptimized />
					)
				)}
				{video.state === "ready" && video.durationSeconds !== null && (
					<span className={styles.length}>
						{duration(video.durationSeconds)}
					</span>
				)}
			</Link>
			<h2>
				<Link href={`/${video.id}`} prefetch={false}>
					{video.title}
				</Link>
			</h2>
			<p className={styles.facts} suppressHydrationWarning>
				{video.ownerName}, {shortDate(video.createdAt)}
				{video.folderName && `, in ${video.folderName}`}
			</p>
			{state && (
				<p className={ui.hidden}>
					{state.title}. {state.text}.
				</p>
			)}
			{video.snippet && <p className={styles.snippet}>“…{video.snippet}…”</p>}
			{note && (
				<p className={video.trimStatus === "failed" ? ui.error : styles.facts}>
					{note}
				</p>
			)}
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
		</li>
	);
}
