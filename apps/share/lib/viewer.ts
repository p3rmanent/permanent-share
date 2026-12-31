import { useEffect, useState } from "react";

export type Account = {
	name: string;
	email: string;
	pictureUrl: string | null;
};

export type Viewer = ({ signedIn: true } & Account) | { signedIn: false };

let asking: Promise<Viewer | null> | null = null;

async function ask(): Promise<Viewer | null> {
	const response = await fetch("/api/me").catch(() => null);
	return response?.ok ? response.json().catch(() => null) : null;
}

export function useViewer() {
	const [viewer, setViewer] = useState<Viewer | null>(null);
	useEffect(() => {
		let stopped = false;
		asking ??= ask().finally(() => {
			asking = null;
		});
		asking.then((answer) => {
			if (!stopped) setViewer(answer);
		});
		return () => {
			stopped = true;
		};
	}, []);
	return viewer;
}
