"use client";

import Link from "next/link";
import {
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/cn";
import { duration as clock, preciseTime } from "@/lib/format";
import { checkRange, MIN_TRIM_SECONDS, trimMessage } from "@/lib/trim-rules";

type Status = {
	status: "uploading" | "processing" | "ready" | "failed";
	progress: number | null;
	error: string | null;
} | null;

type Edge = "start" | "end";

const clamp = (value: number, low: number, high: number) =>
	Math.min(high, Math.max(low, value));

export function Trimmer({
	id,
	url,
	source,
	duration,
	initial,
}: {
	id: string;
	url: string;
	source: string;
	duration: number;
	initial: Status;
}) {
	const video = useRef<HTMLVideoElement>(null);
	const track = useRef<HTMLDivElement>(null);
	const range = useRef({ start: 0, end: duration });
	const [start, setStart] = useState(0);
	const [end, setEnd] = useState(duration);
	const [position, setPosition] = useState(0);
	const [playing, setPlaying] = useState(false);
	const [status, setStatus] = useState<Status>(
		initial?.status === "ready" ? null : initial,
	);
	const [problem, setProblem] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const working =
		status?.status === "uploading" || status?.status === "processing";
	const checked = checkRange(start, end, duration);

	const seek = useCallback((seconds: number) => {
		if (video.current) video.current.currentTime = seconds;
		setPosition(seconds);
	}, []);

	const move = useCallback(
		(edge: Edge, seconds: number) => {
			const now = range.current;
			const rounded = Math.round(seconds * 20) / 20;
			if (edge === "start") {
				now.start = clamp(rounded, 0, Math.max(0, now.end - MIN_TRIM_SECONDS));
				setStart(now.start);
				seek(now.start);
			} else {
				now.end = clamp(
					rounded,
					Math.min(duration, now.start + MIN_TRIM_SECONDS),
					duration,
				);
				setEnd(now.end);
				seek(Math.max(now.start, now.end - 0.05));
			}
			setProblem(null);
		},
		[duration, seek],
	);

	const toggle = useCallback(() => {
		const player = video.current;
		if (!player) return;
		if (!player.paused) return player.pause();
		const { start: from, end: to } = range.current;
		if (player.currentTime < from || player.currentTime >= to - 0.1) {
			player.currentTime = from;
		}
		player.play().catch(() => setProblem("The preview did not start."));
	}, []);

	useEffect(() => {
		if (!playing) return;
		let frame = 0;
		const watch = () => {
			const player = video.current;
			if (player) {
				if (player.currentTime >= range.current.end) player.pause();
				setPosition(player.currentTime);
			}
			frame = requestAnimationFrame(watch);
		};
		frame = requestAnimationFrame(watch);
		return () => cancelAnimationFrame(frame);
	}, [playing]);

	useEffect(() => {
		const onKey = (event: globalThis.KeyboardEvent) => {
			const target = event.target as HTMLElement;
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (target.closest("a, button, input, select, textarea")) return;
			if (event.key === " " || event.key === "k") {
				event.preventDefault();
				toggle();
			} else if (event.key === "i" && video.current) {
				move("start", video.current.currentTime);
			} else if (event.key === "o" && video.current) {
				move("end", video.current.currentTime);
			}
		};
		if (working) return;
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [move, toggle, working]);

	useEffect(() => {
		if (!working) return;
		const timer = setInterval(async () => {
			const response = await fetch(`/api/library/videos/${id}/trim`).catch(
				() => null,
			);
			if (response?.ok) setStatus(await response.json());
		}, 2000);
		return () => clearInterval(timer);
	}, [id, working]);

	const drag = (edge: Edge) => (event: PointerEvent<HTMLDivElement>) => {
		const bar = track.current;
		if (!bar) return;
		if (event.type === "pointerdown") {
			event.currentTarget.setPointerCapture(event.pointerId);
			video.current?.pause();
		} else if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
			return;
		}
		const box = bar.getBoundingClientRect();
		move(edge, clamp((event.clientX - box.left) / box.width, 0, 1) * duration);
	};

	const keys = (edge: Edge) => (event: KeyboardEvent<HTMLDivElement>) => {
		const step = event.shiftKey ? 1 : 0.1;
		const now = range.current[edge];
		const targets: Record<string, number> = {
			ArrowLeft: now - step,
			ArrowDown: now - step,
			ArrowRight: now + step,
			ArrowUp: now + step,
			PageDown: now - 10,
			PageUp: now + 10,
			Home: 0,
			End: duration,
		};
		const target = targets[event.key];
		if (target === undefined) return;
		event.preventDefault();
		move(edge, target);
	};

	const save = async () => {
		video.current?.pause();
		setSaving(true);
		setProblem(null);
		const response = await fetch(`/api/library/videos/${id}/trim`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(range.current),
		}).catch(() => null);
		const body = await response?.json().catch(() => null);
		if (response?.ok) setStatus(body);
		else setProblem(body?.error ?? "This did not work. Try again.");
		setSaving(false);
	};

	if (status?.status === "ready") {
		return (
			<div className="grid gap-3" aria-live="polite">
				<h2>The link now plays the trimmed video</h2>
				<p className="text-muted-foreground">
					The part you cut off is deleted and can't be opened any more.
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<Button size="lg" asChild>
						<Link href={`/${id}`}>Watch it</Link>
					</Button>
					<CopyButton text={url} label="Copy link" />
					<Button variant="quaternary" size="lg" asChild>
						<Link href="/library">Back to the library</Link>
					</Button>
				</div>
			</div>
		);
	}

	const percent = (seconds: number) => `${(seconds / duration) * 100}%`;
	const handle = (edge: Edge, value: number) => (
		<div
			role="slider"
			tabIndex={working ? -1 : 0}
			aria-label={edge === "start" ? "Start" : "End"}
			aria-valuemin={0}
			aria-valuemax={Math.round(duration * 10) / 10}
			aria-valuenow={Math.round(value * 10) / 10}
			aria-valuetext={preciseTime(value)}
			aria-disabled={working}
			className={cn(
				"absolute inset-y-0 w-7 cursor-ew-resize touch-none bg-primary after:absolute after:inset-x-[13px] after:inset-y-3.5 after:bg-primary-foreground",
				edge === "start" ? "-ml-7 rounded-l-sm" : "rounded-r-sm",
			)}
			style={{ left: percent(value) }}
			onPointerDown={drag(edge)}
			onPointerMove={drag(edge)}
			onKeyDown={keys(edge)}
		/>
	);

	return (
		<div className="grid gap-5">
			{/* biome-ignore lint/a11y/useMediaCaption: this is the owner's editing preview, captions are on the watch page */}
			<video
				ref={video}
				src={source}
				className="block max-h-[50vh] w-full rounded-lg bg-black"
				playsInline
				preload="auto"
				onClick={working ? undefined : toggle}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onError={() =>
					setProblem("The preview did not load. Reload the page to try again.")
				}
			/>
			<fieldset className="grid min-w-0 gap-4" disabled={working}>
				<legend className="sr-only">Part to keep</legend>
				<div
					ref={track}
					className={cn(
						"relative mx-7 h-11 rounded-sm bg-secondary",
						working && "pointer-events-none opacity-50",
					)}
				>
					<div
						className="absolute inset-0 border-y-3 border-primary bg-secondary"
						style={{ left: percent(start), right: percent(duration - end) }}
					/>
					<div
						className="absolute inset-y-0 -ml-px w-0.5 bg-foreground-solid"
						style={{ left: percent(position) }}
					/>
					{handle("start", start)}
					{handle("end", end)}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button variant="tertiary" size="lg" onClick={toggle}>
						{playing ? "Pause" : "Play the part you keep"}
					</Button>
					<Button
						variant="quaternary"
						size="lg"
						onClick={() => move("start", video.current?.currentTime ?? 0)}
					>
						Start here
					</Button>
					<Button
						variant="quaternary"
						size="lg"
						onClick={() => move("end", video.current?.currentTime ?? duration)}
					>
						End here
					</Button>
					<p className="ml-auto text-muted-foreground tabular-nums">
						{preciseTime(start)} to {preciseTime(end)}, keeps{" "}
						{clock(end - start)} of {clock(duration)}
					</p>
				</div>
			</fieldset>
			{status?.status === "failed" && !problem && (
				<p role="alert" className="font-medium text-destructive">
					Not trimmed. The full video still plays. {status.error}
				</p>
			)}
			{problem && (
				<p role="alert" className="font-medium text-destructive">
					{problem}
				</p>
			)}
			{checked === "too_long" && (
				<p className="font-medium text-destructive">{trimMessage(checked)}</p>
			)}
			{working ? (
				<div className="grid gap-3" aria-live="polite">
					<p>
						{status.status === "uploading"
							? "Cutting the video. You can leave this page."
							: "Almost done. The new video is being prepared."}
					</p>
					<progress
						max={1}
						value={
							status.status === "uploading" ? (status.progress ?? 0) : undefined
						}
						className="h-2 w-full appearance-none overflow-hidden rounded-full bg-primary/20 indeterminate:animate-pulse indeterminate:bg-primary/40 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
						aria-label="Trimming"
					/>
					<p className="text-muted-foreground">
						The link plays the full video until then.
					</p>
				</div>
			) : (
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="lg"
						disabled={saving || typeof checked === "string"}
						onClick={save}
					>
						{saving ? "One moment…" : "Save trimmed video"}
					</Button>
					<Button variant="quaternary" size="lg" asChild>
						<Link href="/library">Cancel</Link>
					</Button>
					<p className="ml-auto text-muted-foreground tabular-nums">
						Saving deletes the rest for good. The link stays the same.
					</p>
				</div>
			)}
			<p className="text-muted-foreground [@media(hover:none)]:hidden">
				Keyboard: space plays, I sets the start, O sets the end. On a handle,
				arrows move 0.1 second, with Shift 1 second.
			</p>
		</div>
	);
}
