"use client";

import {
	type Ref,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { CapPlayer } from "@/components/cap-player/CapPlayer";
import { Button } from "@/components/ui/button";

export type PlayerHandle = { jumpTo: (seconds: number) => void };

type Props = {
	ref?: Ref<PlayerHandle>;
	title: string;
	hlsUrl: string | null;
	mp4Url: string | null;
	posterUrl: string | null;
	captionsUrl: string | null;
	autoStart: boolean;
	onTime: (seconds: number) => void;
	onEnded: () => void;
	onUnplayable: () => Promise<boolean>;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SPEED_KEY = "share.speed";
const CAPTIONS_KEY = "share.captions";

function remembered(key: string) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function remember(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {}
}

export function Player({
	ref,
	title,
	hlsUrl,
	mp4Url,
	posterUrl,
	captionsUrl,
	autoStart,
	onTime,
	onEnded,
	onUnplayable,
}: Props) {
	const frame = useRef<HTMLElement>(null);
	const time = useRef(onTime);
	const resumeAt = useRef(0);
	const [{ attempt, startAt }, setTry] = useState({ attempt: 0, startAt: 0 });
	const [failed, setFailed] = useState(false);
	const [showCaptions, setShowCaptions] = useState(false);
	const captions = useMemo(
		() =>
			captionsUrl
				? [{ language: "captions", label: "Captions", url: captionsUrl }]
				: [],
		[captionsUrl],
	);

	useEffect(() => {
		time.current = onTime;
	}, [onTime]);

	useImperativeHandle(ref, () => ({
		jumpTo(seconds) {
			const video = frame.current?.querySelector("video");
			if (!video) return;
			video.currentTime = seconds;
			video.play().catch(() => {});
		},
	}));

	useEffect(() => setShowCaptions(remembered(CAPTIONS_KEY) === "on"), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt mounts a new video element
	useEffect(() => {
		const video = frame.current?.querySelector("video");
		if (!video) return;
		const saved = Number(remembered(SPEED_KEY));
		const speed = SPEEDS.includes(saved) ? saved : 1;
		video.defaultPlaybackRate = speed;
		video.playbackRate = speed;
		const onRate = () => {
			if (video.defaultPlaybackRate !== video.playbackRate)
				video.defaultPlaybackRate = video.playbackRate;
			remember(SPEED_KEY, String(video.playbackRate));
		};
		const onUpdate = () => {
			if (video.currentTime === 0) return;
			resumeAt.current = video.currentTime;
			time.current(video.currentTime);
		};
		video.addEventListener("ratechange", onRate);
		video.addEventListener("timeupdate", onUpdate);
		return () => {
			video.removeEventListener("ratechange", onRate);
			video.removeEventListener("timeupdate", onUpdate);
		};
	}, [attempt]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const { key, metaKey, ctrlKey, altKey, target } = event;
			const player = frame.current?.querySelector("video")?.parentElement;
			if (!(target instanceof Element) || player?.contains(target)) return;
			if (target.closest("input, textarea, select")) return;
			if (/^( |Enter)$/.test(key) && target.closest("button, a")) return;
			const handled = !player?.dispatchEvent(
				new KeyboardEvent("keydown", {
					key,
					metaKey,
					ctrlKey,
					altKey,
					cancelable: true,
				}),
			);
			if (player && handled) event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	return (
		<section
			ref={frame}
			className="relative overflow-hidden rounded-xl bg-black shadow-sm max-sm:rounded-none max-sm:shadow-none [&>div:not(:fullscreen)]:max-h-[calc(100dvh-120px)]"
			aria-label={`Video player: ${title}`}
		>
			<CapPlayer
				key={attempt}
				source={{ hls: hlsUrl ?? undefined, mp4: mp4Url ?? undefined }}
				title={title}
				poster={posterUrl ?? undefined}
				aspectRatio="var(--ratio)"
				autoPlay={autoStart || attempt > 0}
				startAt={startAt}
				speeds={SPEEDS}
				captions={captions}
				showCaptions={showCaptions}
				onCaptionsChange={(on) => remember(CAPTIONS_KEY, on ? "on" : "off")}
				onEnded={onEnded}
				onError={() => {
					onUnplayable().then((changed) => setFailed(!changed));
				}}
			/>
			{failed && (
				<div
					role="alert"
					data-theme="dark"
					className="absolute inset-0 z-3 flex flex-col items-center justify-center gap-3 bg-background p-6 text-center font-medium text-foreground"
				>
					<p className="max-w-[34ch] text-balance">
						The video stopped loading. Your connection may have dropped.
					</p>
					<Button
						size="lg"
						onClick={() => {
							setFailed(false);
							setTry({ attempt: attempt + 1, startAt: resumeAt.current });
						}}
					>
						Try again
					</Button>
				</div>
			)}
		</section>
	);
}
