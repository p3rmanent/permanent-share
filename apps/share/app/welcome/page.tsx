"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LogoMark } from "@/components/logo";
import ui from "@/components/ui/ui.module.css";
import { returnPath } from "@/lib/return-path";
import { signIn } from "./actions";

export default function Welcome() {
	const token = useRef("");
	const [error, setError] = useState<string | null>(null);
	const [pending, start] = useTransition();

	useEffect(() => {
		const take = () => {
			if (!window.location.hash) return;
			token.current = window.location.hash.slice(1);
			window.history.replaceState(null, "", window.location.pathname);
			setError(null);
		};
		take();
		window.addEventListener("hashchange", take);
		return () => window.removeEventListener("hashchange", take);
	}, []);

	return (
		<main className={ui.panel}>
			<title>Sign in · Permanent Share</title>
			<LogoMark size={32} />
			<h1>Welcome to Permanent Share</h1>
			<p className={ui.muted}>
				This link works once and signs you in on this browser.
			</p>
			{error ? (
				<p role="alert" className={ui.error}>
					{error}
				</p>
			) : (
				<button
					type="button"
					className={ui.primary}
					disabled={pending}
					onClick={() =>
						start(async () => {
							const problem = await signIn(token.current, returnPath()).catch(
								() => null,
							);
							setError(
								problem === null
									? "The connection failed. Open the link again."
									: (problem ?? null),
							);
						})
					}
				>
					{pending ? "Signing in…" : "Sign in"}
				</button>
			)}
		</main>
	);
}
