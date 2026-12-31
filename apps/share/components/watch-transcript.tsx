"use client";

import { memo, useEffect, useId, useState } from "react";
import { clock } from "@/components/cap-player/CapPlayer";
import type { TranscriptLine, TranscriptView } from "@/lib/transcript-view";
import styles from "./watch.module.css";

const CHECK_EVERY = 5000;
const CHECKS = { working: 120, none: 6 };

export function useTranscript(id: string, ready: boolean) {
	const [transcript, setTranscript] = useState<TranscriptView | null>(null);

	useEffect(() => {
		if (!ready) return;
		let timer: ReturnType<typeof setTimeout>;
		let stopped = false;
		let checks = 0;
		const check = async () => {
			const response = await fetch(`/api/videos/${id}/transcript`).catch(
				() => null,
			);
			const next: TranscriptView | null = response?.ok
				? await response.json().catch(() => null)
				: null;
			if (stopped) return;
			if (next) setTranscript(next);
			if (next?.status !== "working" && next?.status !== "none") return;
			if (++checks < CHECKS[next.status])
				timer = setTimeout(check, CHECK_EVERY);
		};
		check();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [id, ready]);

	return transcript;
}

const Line = memo(function Line({
	line,
	current,
	onJump,
}: {
	line: TranscriptLine;
	current: boolean;
	onJump: (seconds: number) => void;
}) {
	return (
		<li>
			<button
				type="button"
				className={styles.line}
				aria-current={current || undefined}
				onClick={() => onJump(line.start)}
			>
				<span className={styles.stamp}>{clock(line.start)}</span>
				<span>{line.text}</span>
			</button>
		</li>
	);
});

export function Transcript({
	lines,
	current,
	onJump,
}: {
	lines: TranscriptLine[];
	current: number;
	onJump: (seconds: number) => void;
}) {
	const heading = useId();
	return (
		<section className={styles.transcript} aria-labelledby={heading}>
			<h2 id={heading}>Transcript</h2>
			<ol>
				{lines.map((line, index) => (
					<Line
						key={line.start}
						line={line}
						current={index === current}
						onJump={onJump}
					/>
				))}
			</ol>
		</section>
	);
}
