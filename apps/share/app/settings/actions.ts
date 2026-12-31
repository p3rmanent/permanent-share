"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, currentUser, endWebSession } from "@/lib/auth";
import * as library from "@/lib/library";
import { renamePerson } from "@/lib/people";

export type KeyResult = { error?: string; token?: string };

const MAX_KEYS = 20;
const SIGNED_OUT = { error: "You are signed out. Reload the page." };

const text = (value: unknown, limit: number) =>
	typeof value === "string"
		? value.replace(/\s+/g, " ").trim().slice(0, limit)
		: "";

export async function saveName(value: string): Promise<KeyResult> {
	const user = await currentUser();
	if (!user) return SIGNED_OUT;
	const name = text(value, 100);
	if (!name) return { error: "Write your name." };
	await renamePerson(user.id, name);
	refresh();
	return {};
}

export async function createKey(label: string): Promise<KeyResult> {
	const user = await currentUser();
	if (!user) return SIGNED_OUT;
	const name = text(label, 60);
	if (!name) return { error: "Name the key, so you know later what uses it." };
	if ((await library.listKeys(user.id)).length >= MAX_KEYS) {
		return { error: `Revoke a key first. You can have ${MAX_KEYS}.` };
	}
	const token = await createSession(user.id, "key", name);
	refresh();
	return { token };
}

export async function revokeKey(id: string): Promise<KeyResult> {
	const user = await currentUser();
	if (!user) return SIGNED_OUT;
	await library.revokeKey(user.id, String(id));
	refresh();
	return {};
}

export async function addWord(term: string): Promise<KeyResult> {
	if (!(await currentUser())) return SIGNED_OUT;
	const word = text(term, 50);
	if (word.length < 2) return { error: "Write a word or a name." };
	if (word.split(" ").length > 6) return { error: "Use at most six words." };
	if (!(await library.addTerm(word))) {
		return { error: "This word is already there, or the list is full." };
	}
	refresh();
	return {};
}

export async function removeWord(id: string): Promise<KeyResult> {
	if (!(await currentUser())) return SIGNED_OUT;
	await library.removeTerm(String(id));
	refresh();
	return {};
}

export async function signOut() {
	await endWebSession();
	redirect("/login");
}
