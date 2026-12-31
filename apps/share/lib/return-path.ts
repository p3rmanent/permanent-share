const KEY = "return-to";
const DAY = 86_400_000;

export function rememberReturn(path: string) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
	} catch {}
}

export function returnPath(): string | null {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
		return saved && Date.now() - saved.at < DAY ? String(saved.path) : null;
	} catch {
		return null;
	}
}
