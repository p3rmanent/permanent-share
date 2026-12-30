const HOME = "/library";
const BASE = "https://share.invalid";

export function safeNext(next: string | null | undefined) {
	if (!next?.startsWith("/") || next.length > 1000) return HOME;
	const url = URL.canParse(next, BASE) ? new URL(next, BASE) : null;
	if (url?.origin !== BASE || url.pathname.startsWith("//")) return HOME;
	return `${url.pathname}${url.search}${url.hash}`;
}
