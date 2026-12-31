"use client";

import { useEffect } from "react";
import { Notice, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
	error,
	retry,
}: {
	error: unknown;
	retry: () => void;
}) {
	useEffect(() => console.error(error), [error]);
	return (
		<Shell account={false}>
			<Notice
				title="Something went wrong on our side"
				action={
					<Button size="lg" onClick={() => retry()}>
						Try again
					</Button>
				}
			>
				Your link is fine. Try again in a moment.
			</Notice>
		</Shell>
	);
}
