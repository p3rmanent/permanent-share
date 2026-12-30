export type DesktopRequest = { port: number | null; state: string };

export function parseDesktopRequest(
	query: URLSearchParams,
): DesktopRequest | null {
	const state = query.get("state") ?? "";
	if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) return null;
	const port = query.get("port");
	if (port === null || port === "") return { port: null, state };
	const number = Number(port);
	if (!/^\d+$/.test(port) || number < 1024 || number > 65535) return null;
	return { port: number, state };
}

export function desktopCallback(
	{ port, state }: DesktopRequest,
	token: string,
	userId: string,
) {
	const query = new URLSearchParams({
		type: "api_key",
		api_key: token,
		user_id: userId,
		state,
	});
	return port === null
		? `permanent-share://signin?${query}`
		: `http://127.0.0.1:${port}/?${query}`;
}
