import "server-only";
import type { User } from "@/lib/auth";
import { sql } from "@/lib/db";

export async function getPerson(id: string) {
	const [person] = await sql<User>`
		SELECT id, email, name, picture_url AS "pictureUrl" FROM users WHERE id = ${id}`;
	return person ?? null;
}

export const renamePerson = (id: string, name: string) =>
	sql`UPDATE users SET name = ${name}, name_edited = true WHERE id = ${id}`;
