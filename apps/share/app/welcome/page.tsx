"use client";

import { useState, useTransition } from "react";
import { signIn } from "./actions";

export default function Welcome() {
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();
	return (
		<main>
			<h1>Permanent Share</h1>
			<button
				type="button"
				disabled={pending}
				onClick={() =>
					start(async () => {
						const token = window.location.hash.slice(1);
						setError((await signIn(token)) ?? null);
					})
				}
			>
				Sign in
			</button>
			{error && <p role="alert">{error}</p>}
		</main>
	);
}
