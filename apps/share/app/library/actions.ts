"use server";

import { refresh } from "next/cache";
import { currentUser } from "@/lib/auth";
import { isVideoId } from "@/lib/ids";
import * as library from "@/lib/library";
import { cleanTitle, deleteVideo, getVideo, renameVideo } from "@/lib/videos";

export type Result = { error?: string };

const SIGNED_OUT = { error: "You are signed out. Reload the page." };
const GONE = { error: "This video is gone." };

const text = (value: unknown, limit: number) =>
	typeof value === "string"
		? value.replace(/\s+/g, " ").trim().slice(0, limit)
		: "";

async function openVideo(id: unknown) {
	const video =
		typeof id === "string" && isVideoId(id) ? await getVideo(id) : null;
	return video && video.state !== "deleted" ? video : null;
}

export async function renameVideoTo(
	id: string,
	title: string,
): Promise<Result> {
	if (!(await currentUser())) return SIGNED_OUT;
	const name = cleanTitle(title);
	if (!name) return { error: "Give the video a title." };
	const video = await openVideo(id);
	if (!video) return GONE;
	await renameVideo(video.id, name);
	refresh();
	return {};
}

export async function moveVideoTo(
	id: string,
	folderId: string | null,
	newFolder?: string,
): Promise<Result> {
	const user = await currentUser();
	if (!user) return SIGNED_OUT;
	const video = await openVideo(id);
	if (!video) return GONE;
	let target = typeof folderId === "string" ? folderId : null;
	if (newFolder !== undefined) {
		const name = text(newFolder, 80);
		if (!name) return { error: "Give the folder a name." };
		target = await library.createFolder(name, user.id);
		if (!target) return { error: "A folder with this name already exists." };
	}
	if (!(await library.moveVideo(video.id, target))) {
		return { error: "This folder is gone. Reload the page." };
	}
	refresh();
	return {};
}

export async function removeVideo(id: string): Promise<Result> {
	if (!(await currentUser())) return SIGNED_OUT;
	const video = await openVideo(id);
	if (video) await deleteVideo(video.id);
	refresh();
	return {};
}

export async function addFolder(name: string): Promise<Result> {
	const user = await currentUser();
	if (!user) return SIGNED_OUT;
	const clean = text(name, 80);
	if (!clean) return { error: "Give the folder a name." };
	if (!(await library.createFolder(clean, user.id))) {
		return { error: "A folder with this name already exists." };
	}
	refresh();
	return {};
}

export async function renameFolderTo(
	id: string,
	name: string,
): Promise<Result> {
	if (!(await currentUser())) return SIGNED_OUT;
	const clean = text(name, 80);
	if (!clean) return { error: "Give the folder a name." };
	if (!(await library.renameFolder(String(id), clean))) {
		return { error: "A folder with this name already exists." };
	}
	refresh();
	return {};
}

export async function removeFolder(id: string): Promise<Result> {
	if (!(await currentUser())) return SIGNED_OUT;
	await library.deleteFolder(String(id));
	refresh();
	return {};
}
