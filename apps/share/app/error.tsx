"use client";

import { useEffect } from "react";
import { Notice, Shell } from "@/components/shell";
import styles from "@/components/shell.module.css";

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
					<button
						type="button"
						className={styles.action}
						onClick={() => retry()}
					>
						Try again
					</button>
				}
			>
				Your link is fine. Try again in a moment.
			</Notice>
		</Shell>
	);
}
