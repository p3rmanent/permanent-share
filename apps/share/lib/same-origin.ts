export function sameOrigin(request: Request) {
	const origin = request.headers.get("origin");
	const host =
		request.headers.get("x-forwarded-host") ?? request.headers.get("host");
	return Boolean(
		origin && URL.canParse(origin) && new URL(origin).host === host,
	);
}
