import { withUser } from "@/lib/http";

export const GET = (request: Request) =>
	withUser(request, async ({ id, email, name }) =>
		Response.json({ id, email, name }),
	);
