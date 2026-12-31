"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function LibraryError() {
	return (
		<main className="p-4 md:p-9" role="alert">
			<h1 className="sr-only">Library</h1>
			<EmptyState
				title="The library did not load"
				action={
					<Button variant="tertiary" onClick={() => window.location.reload()}>
						Try again
					</Button>
				}
			>
				Your videos are safe. Try again in a moment.
			</EmptyState>
		</main>
	);
}
