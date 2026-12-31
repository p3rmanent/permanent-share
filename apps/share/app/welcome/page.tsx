"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SignInCard } from "@/app/login/card";
import { Button } from "@/components/ui/button";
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
		<>
			<title>Sign in · Permanent Share</title>
			<SignInCard
				title="Welcome to Permanent Share"
				problem={error}
				action={
					!error && (
						<Button
							variant="tertiary"
							size="lg"
							disabled={pending}
							onClick={() =>
								start(async () => {
									const problem = await signIn(
										token.current,
										returnPath(),
									).catch(() => null);
									setError(
										problem === null
											? "The connection failed. Open the link again."
											: (problem ?? null),
									);
								})
							}
						>
							{pending ? "Signing in…" : "Sign in"}
						</Button>
					)
				}
			>
				<p>This link works once and signs you in on this browser.</p>
			</SignInCard>
		</>
	);
}
