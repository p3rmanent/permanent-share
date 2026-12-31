"use client";

import {
	type CSSProperties,
	memo,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { clock } from "@/components/cap-player/CapPlayer";
import type { TranscriptLine, TranscriptView } from "@/lib/transcript-view";
import styles from "./watch-transcript.module.css";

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
			else setTranscript(null);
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

const BARS = [5, 9, 14, 8, 16, 11, 18, 12, 7, 15, 10, 6];
const WORDS = [
	[44, 68, 30, 86, 52, 40, 74],
	[72, 36, 58, 48, 92, 34],
	[38, 80, 46, 62],
];

function Writing() {
	let order = 0;
	return (
		<div className={styles.writing} aria-hidden="true">
			{WORDS.map((words) => (
				<div key={words.join()} className={styles.row}>
					<i className={styles.time} />
					<div className={styles.words}>
						{words.map((width) => (
							<i
								key={width}
								style={{ width, "--order": order++ } as CSSProperties}
							/>
						))}
					</div>
				</div>
			))}
		</div>
	);
}

export function Transcript({
	transcript,
	current,
	onJump,
}: {
	transcript: TranscriptView | null;
	current: number;
	onJump: (seconds: number) => void;
}) {
	const heading = useId();
	const watched = useRef(false);
	const status = transcript?.status;
	const working = status === "working" || status === "none";
	if (working) watched.current = true;
	if (!transcript || (!working && status !== "ready")) return null;

	return (
		<section
			className={styles.card}
			data-fresh={watched.current || undefined}
			aria-labelledby={heading}
		>
			<header className={styles.header}>
				<h2 id={heading}>Transcript</h2>
				{working && (
					<output className={styles.status}>
						<span className={styles.wave} aria-hidden="true">
							{BARS.map((height, index) => (
								<i
									key={height}
									style={{ height, "--order": index } as CSSProperties}
								/>
							))}
						</span>
						Listening and writing it down
					</output>
				)}
			</header>
			{working ? (
				<Writing />
			) : (
				<ol className={styles.lines}>
					{transcript.lines.map((line, index) => (
						<Line
							key={line.start}
							line={line}
							current={index === current}
							onJump={onJump}
						/>
					))}
				</ol>
			)}
		</section>
	);
}
