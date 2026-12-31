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
import { cn } from "@/lib/cn";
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
				className="grid w-full grid-cols-[48px_1fr] rounded-sm px-2 py-1.5 text-left font-medium text-foreground transition-[background-color] duration-100 hover:bg-hover active:bg-pressed aria-[current]:bg-raised aria-[current]:shadow-chip pointer-coarse:py-3"
				aria-current={current || undefined}
				onClick={() => onJump(line.start)}
			>
				<span className="text-muted-foreground tabular-nums">
					{clock(line.start)}
				</span>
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
		<div aria-hidden="true">
			{WORDS.map((words) => (
				<div
					key={words.join()}
					className="grid grid-cols-[48px_1fr] items-start px-2 py-1.5"
				>
					<i className="my-1.5 h-2 w-6.5 rounded-full bg-foreground-solid opacity-10" />
					<div
						className={cn(
							styles.words,
							"flex flex-wrap gap-x-2 overflow-hidden",
						)}
					>
						{words.map((width) => (
							<i
								key={width}
								className="my-1.5 h-2 rounded-full bg-foreground-solid"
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
			className="mt-7 rounded-md bg-card p-3 max-sm:mx-4 max-sm:mt-6"
			aria-labelledby={heading}
		>
			<header className="mb-2 flex min-h-5 items-center justify-between gap-x-4 gap-y-1.5 px-2 font-medium max-sm:flex-wrap">
				<h2 id={heading}>Transcript</h2>
				{working && (
					<output className="flex items-center gap-2.5 text-muted-foreground">
						<span
							className={cn(styles.wave, "flex h-4.5 items-center gap-0.5")}
							aria-hidden="true"
						>
							{BARS.map((height, index) => (
								<i
									key={height}
									className="w-0.5 rounded-full bg-foreground-solid"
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
				<ol className={cn(watched.current && styles.arrive)}>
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
