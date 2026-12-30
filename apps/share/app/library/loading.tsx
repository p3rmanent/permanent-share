import styles from "./library.module.css";

const PLACES = ["a", "b", "c", "d", "e", "f"];

export default function Loading() {
	return (
		<main className={styles.main} aria-busy="true">
			<p className={styles.loading} aria-live="polite">
				Loading the library…
			</p>
			<div className={styles.loadingRows} aria-hidden="true">
				{PLACES.map((place) => (
					<div key={place} className={styles.placeholder} />
				))}
			</div>
		</main>
	);
}
