"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { RenameDialog } from "@/components/rename-dialog";
import { Person } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import { FolderIcon } from "@/components/ui/folder-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, Input } from "@/components/ui/input";
import { Menu, MenuItem } from "@/components/ui/menu";
import { Select, SelectItem } from "@/components/ui/select";
import { Status, type StatusKind } from "@/components/ui/status";
import { Cell, Row } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { duration, shortDate } from "@/lib/format";
import type { Folder, LibraryVideo } from "@/lib/library";
import { trimMessage } from "@/lib/trim-rules";
import { moveVideoTo, removeVideo } from "./actions";
import { edgeCell, medium, wide, widest } from "./video-table";

const NO_FOLDER = "none";
const NEW_FOLDER = "new";

const cellLink =
	"flex w-fit max-w-full items-center gap-1.5 rounded-sm p-0.5 pr-1 no-underline transition-colors duration-200 hover:bg-hover active:bg-pressed pointer-coarse:py-2";
const LONG_WAIT_MS = 6 * 3600 * 1000;

const noteText = "mb-2 pl-9.5 text-muted-foreground wrap-anywhere";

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
	const [folder, setFolder] = useState(video.folderId ?? NO_FOLDER);
	return (
		<>
			<Field label="Folder">
				<Select
					name="folder"
					aria-label="Folder"
					value={folder}
					onValueChange={setFolder}
				>
					<SelectItem value={NO_FOLDER}>No folder</SelectItem>
					{folders.map(({ id, name }) => (
						<SelectItem key={id} value={id}>
							{name}
						</SelectItem>
					))}
					<SelectItem value={NEW_FOLDER}>New folder…</SelectItem>
				</Select>
			</Field>
			{folder === NEW_FOLDER && (
				<Field label="Name of the new folder">
					<Input name="name" maxLength={80} autoComplete="off" required />
				</Field>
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
	const menu = useRef<HTMLSpanElement>(null);
	const close = () => {
		setOpen(null);
		menu.current?.querySelector("button")?.focus();
	};
	const mine = video.ownerId === userId;
	const status = statusOf(video);
	const note = trimNote(video);
	const trimming =
		video.trimStatus === "uploading" || video.trimStatus === "processing";
	return (
		<Row>
			<Cell className={edgeCell}>
				<Link
					href={`/${video.id}`}
					prefetch={false}
					className={cn(cellLink, "-ml-0.5")}
					title={video.title}
				>
					<span className="relative h-5 w-8 shrink-0 overflow-hidden rounded-xs bg-secondary">
						{video.posterUrl && (
							<Image
								src={video.posterUrl}
								alt=""
								fill
								unoptimized
								className="object-cover"
							/>
						)}
					</span>
					<span className="truncate">{video.title}</span>
				</Link>
				{video.snippet && <p className={noteText}>“…{video.snippet}…”</p>}
				{note && (
					<p
						className={cn(
							noteText,
							video.trimStatus === "failed" && "text-destructive",
						)}
					>
						{note}
					</p>
				)}
			</Cell>
			<Cell className={medium} title={status.help}>
				<Status kind={status.kind} label={status.label} />
			</Cell>
			<Cell className={widest}>
				{video.folderName && (
					<span className="flex min-w-0 items-center gap-1.5">
						<FolderIcon name={video.folderName} />
						<span className="truncate">{video.folderName}</span>
					</span>
				)}
			</Cell>
			<Cell className={wide}>
				<Link
					href={`/people/${mine ? "me" : video.ownerId}`}
					prefetch={false}
					className={cn(cellLink, "-ml-0.5")}
				>
					<Person name={video.ownerName} you={mine} />
				</Link>
			</Cell>
			<Cell className={cn("text-right tabular-nums", medium)}>
				{video.durationSeconds === null ? "—" : duration(video.durationSeconds)}
			</Cell>
			<Cell
				className={cn("whitespace-nowrap text-right tabular-nums", wide)}
				suppressHydrationWarning
			>
				{shortDate(video.createdAt)}
			</Cell>
			<Cell className="pr-4 md:pr-5">
				<div className="flex items-center justify-end gap-1">
					<CopyButton
						text={video.url}
						label="Copy link"
						describe={`Copy link to ${video.title}`}
						variant="quaternary"
						size="sm"
					/>
					<span ref={menu} className="flex">
						<Menu label={`More for ${video.title}`}>
							<MenuItem onSelect={() => setOpen("rename")}>Rename</MenuItem>
							<MenuItem onSelect={() => setOpen("move")}>
								Move to folder
							</MenuItem>
							{video.state === "ready" && (
								<MenuItem asChild>
									<Link href={`/library/${video.id}/trim`}>
										{trimming ? "See trimming" : "Trim"}
									</Link>
								</MenuItem>
							)}
							<MenuItem danger onSelect={() => setOpen("delete")}>
								Delete
							</MenuItem>
						</Menu>
					</span>
				</div>
				{open === "rename" && (
					<RenameDialog id={video.id} title={video.title} onClose={close} />
				)}
				{open === "move" && (
					<FormDialog
						title="Move to folder"
						submit="Move"
						onSubmit={(data) => {
							const folder = String(data.get("folder") ?? NO_FOLDER);
							return folder === NEW_FOLDER
								? moveVideoTo(video.id, null, String(data.get("name") ?? ""))
								: moveVideoTo(video.id, folder === NO_FOLDER ? null : folder);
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
						<p className="font-medium text-muted-foreground">
							The link stops working for everyone who has it. This cannot be
							undone.
						</p>
					</FormDialog>
				)}
			</Cell>
		</Row>
	);
}
