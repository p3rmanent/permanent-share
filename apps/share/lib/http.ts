import "server-only";
import { requestUser, type User } from "@/lib/auth";
import { CapApiError } from "@/lib/cap";

export const problem = (status: number, error: string) =>
	Response.json({ error }, { status });

export async function readJson(request: Request) {
	const body: unknown = await request.json().catch(() => null);
	return body && typeof body === "object" && !Array.isArray(body)
		? (body as Record<string, unknown>)
		: {};
}

export async function withUser(
	request: Request,
	handle: (user: User) => Promise<Response>,
) {
	try {
		const user = await requestUser(request);
		return user ? await handle(user) : problem(401, "signed_out");
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		if (error instanceof CapApiError) {
			return problem(error.status === 429 ? 429 : 502, error.code);
		}
		return problem(500, "server_error");
	}
}
