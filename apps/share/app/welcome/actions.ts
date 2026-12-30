"use server";

import { redirect } from "next/navigation";
import { redeemLoginLink, startWebSession } from "@/lib/auth";

export async function signIn(token: string) {
	const userId = await redeemLoginLink(token);
	if (!userId) return "This sign-in link was already used or has expired.";
	await startWebSession(userId);
	redirect("/library");
}
