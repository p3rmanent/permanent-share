import "server-only";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";

export async function pageUser(path: string) {
	const user = await currentUser();
	return user ?? redirect(`/login?next=${encodeURIComponent(path)}`);
}
