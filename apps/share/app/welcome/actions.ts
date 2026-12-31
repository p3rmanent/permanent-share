"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { redeemLoginLink, startWebSession } from "@/lib/auth";
import { safeNext } from "@/lib/next-path";
import { allowed, callerAddress } from "@/lib/rate-limit";

export async function signIn(token: string, next: string | null) {
	if (!(await allowed("link", callerAddress(await headers()), 20, 600))) {
		return "Too many tries. Wait ten minutes and try again.";
	}
	const userId =
		typeof token === "string" && /^[\w-]{43}$/.test(token)
			? await redeemLoginLink(token)
			: null;
	if (!userId) {
		return "This link was already used or has expired. Ask for a new one.";
	}
	await startWebSession(userId);
	redirect(safeNext(next));
}
