"use client";

import ui from "@/components/ui/ui.module.css";
import styles from "./library.module.css";

export default function LibraryError() {
	return (
		<main className={styles.main}>
			<div className={styles.empty} role="alert">
				<h1>The library did not load</h1>
				<p>Your videos are safe. Try again in a moment.</p>
				<button
					type="button"
					className={ui.primary}
					onClick={() => window.location.reload()}
				>
					Try again
				</button>
			</div>
		</main>
	);
}
