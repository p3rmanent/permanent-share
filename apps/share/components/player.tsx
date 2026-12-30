"use client";

import {
	type CSSProperties,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { PlayerEngine } from "@/components/player-engine";
import { Icon } from "@/components/player-icons";
import styles from "./player.module.css";

export type PlayerHandle = { jumpTo: (seconds: number) => void };

type Props = {
	ref?: Ref<PlayerHandle>;
	title: string;
	hlsUrl: string | null;
	mp4Url: string | null;
	posterUrl: string | null;
	durationSeconds: number | null;
	captionsUrl: string | null;
	autoStart: boolean;
	onTime: (seconds: number) => void;
	onEnded: () => void;
	onUnplayable: () => Promise<boolean>;
};

type ScreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SPEED_KEY = "share.speed";
const CAPTIONS_KEY = "share.captions";
const CONTROLS_HIDE_AFTER = 2200;
const BLACK = 18;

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

export function clock(seconds: number) {
	const whole = Math.max(0, Math.floor(seconds));
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor((whole % 3600) / 60);
	const rest = String(whole % 60).padStart(2, "0");
	return hours
		? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
		: `${minutes}:${rest}`;
}

function spoken(seconds: number) {
	const whole = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(whole / 60);
	return `${minutes ? `${minutes} min ` : ""}${whole % 60} s`;
}

function isBlack(image: HTMLImageElement) {
	const canvas = document.createElement("canvas");
	canvas.width = 32;
	canvas.height = 18;
	const context = canvas.getContext("2d");
	if (!context) return false;
	context.drawImage(image, 0, 0, 32, 18);
	const { data } = context.getImageData(0, 0, 32, 18);
	return data.every((value, index) => index % 4 === 3 || value < BLACK);
}

export function Player({
	ref,
	title,
	hlsUrl,
	mp4Url,
	posterUrl,
	durationSeconds,
	captionsUrl,
	autoStart,
	onTime,
	onEnded,
	onUnplayable,
}: Props) {
	const frameRef = useRef<HTMLDivElement>(null);
	const videoRef = useRef<ScreenVideo>(null);
	const engineRef = useRef<PlayerEngine | null>(null);
	const nextSeek = useRef<number | null>(null);
	const autoStartRef = useRef(autoStart);
	const events = useRef({ onTime, onEnded, onUnplayable });

	const [poster, setPoster] = useState(posterUrl);
	const [started, setStarted] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [ended, setEnded] = useState(false);
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);
	const [time, setTime] = useState(0);
	const [duration, setDuration] = useState(durationSeconds ?? 0);
	const [buffered, setBuffered] = useState(0);
	const [speed, setSpeed] = useState(1);
	const [muted, setMuted] = useState(false);
	const [startedSilently, setStartedSilently] = useState(false);
	const [captionsOn, setCaptionsOn] = useState(false);
	const [caption, setCaption] = useState("");
	const [full, setFull] = useState(false);
	const [idle, setIdle] = useState(false);

	useEffect(() => {
		events.current = { onTime, onEnded, onUnplayable };
	});

	const play = useCallback(async () => {
		setFailed(false);
		await engineRef.current?.play().catch(() => {});
	}, []);

	const pause = useCallback(() => engineRef.current?.pause(), []);

	const seek = useCallback((seconds: number) => {
		const video = videoRef.current;
		if (!video) return;
		const end = Number.isFinite(video.duration) ? video.duration : seconds;
		const target = Math.min(Math.max(0, seconds), end);
		setTime(target);
		setEnded(false);
		if (video.seeking) nextSeek.current = target;
		else video.currentTime = target;
	}, []);

	const toggle = useCallback(() => {
		const video = videoRef.current;
		if (!video) return;
		if (video.paused) play();
		else pause();
	}, [play, pause]);

	const toggleFull = useCallback(() => {
		const frame = frameRef.current;
		const video = videoRef.current;
		if (document.fullscreenElement) document.exitFullscreen();
		else if (frame?.requestFullscreen)
			frame.requestFullscreen().catch(() => {});
		else video?.webkitEnterFullscreen?.();
	}, []);

	const changeSpeed = useCallback((value: number) => {
		const video = videoRef.current;
		if (!video) return;
		video.defaultPlaybackRate = value;
		video.playbackRate = value;
		setSpeed(value);
		remember(SPEED_KEY, String(value));
	}, []);

	const toggleCaptions = useCallback(() => {
		setCaptionsOn((on) => {
			remember(CAPTIONS_KEY, on ? "off" : "on");
			return !on;
		});
	}, []);

	const toggleMuted = useCallback(() => {
		const video = videoRef.current;
		if (video) video.muted = !video.muted;
	}, []);

	useImperativeHandle(
		ref,
		() => ({
			jumpTo(seconds) {
				seek(seconds);
				play();
			},
		}),
		[seek, play],
	);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;
		const saved = Number(remembered(SPEED_KEY));
		const rate = SPEEDS.includes(saved) ? saved : 1;
		video.defaultPlaybackRate = rate;
		video.playbackRate = rate;
		setSpeed(rate);
		setCaptionsOn(remembered(CAPTIONS_KEY) === "on");
	}, []);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;
		const engine = new PlayerEngine(video, { hlsUrl, mp4Url }, async () => {
			if (!(await events.current.onUnplayable())) setFailed(true);
		});
		engineRef.current = engine;
		if (autoStartRef.current) {
			engine.play().catch((error: unknown) => {
				if (!(error instanceof DOMException)) return;
				if (error.name !== "NotAllowedError") return;
				video.muted = true;
				setStartedSilently(true);
				engine.play().catch(() => {
					video.muted = false;
					setStartedSilently(false);
				});
			});
		}
		const online = () => {
			if (video.error || video.readyState < 3) engine.retry();
		};
		window.addEventListener("online", online);
		return () => {
			window.removeEventListener("online", online);
			engineRef.current = null;
			engine.destroy();
		};
	}, [hlsUrl, mp4Url]);

	useEffect(() => {
		setPoster(posterUrl);
		if (!posterUrl) return;
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.onload = () => {
			if (isBlack(image)) setPoster(null);
		};
		image.src = posterUrl;
		return () => {
			image.onload = null;
		};
	}, [posterUrl]);

	useEffect(() => {
		const track = videoRef.current?.textTracks[0];
		if (!track || !captionsUrl) return;
		track.mode = captionsOn ? "hidden" : "disabled";
		const show = () => {
			const cues = Array.from(track.activeCues ?? []) as VTTCue[];
			setCaption(
				cues.map((cue) => cue.getCueAsHTML().textContent ?? "").join("\n"),
			);
		};
		track.addEventListener("cuechange", show);
		show();
		return () => track.removeEventListener("cuechange", show);
	}, [captionsUrl, captionsOn]);

	useEffect(() => {
		const video = videoRef.current;
		const track = video?.textTracks[0];
		if (!video || !track) return;
		const enter = () => {
			if (captionsOn) track.mode = "showing";
		};
		const leave = () => {
			track.mode = captionsOn ? "hidden" : "disabled";
		};
		video.addEventListener("webkitbeginfullscreen", enter);
		video.addEventListener("webkitendfullscreen", leave);
		return () => {
			video.removeEventListener("webkitbeginfullscreen", enter);
			video.removeEventListener("webkitendfullscreen", leave);
		};
	}, [captionsOn]);

	useEffect(() => {
		const changed = () =>
			setFull(document.fullscreenElement === frameRef.current);
		document.addEventListener("fullscreenchange", changed);
		return () => document.removeEventListener("fullscreenchange", changed);
	}, []);

	useEffect(() => {
		const frame = frameRef.current;
		if (!full || !playing || !frame) {
			setIdle(false);
			return;
		}
		let timer: ReturnType<typeof setTimeout>;
		const wake = () => {
			setIdle(false);
			clearTimeout(timer);
			timer = setTimeout(() => setIdle(true), CONTROLS_HIDE_AFTER);
		};
		wake();
		const signals = ["pointermove", "pointerdown", "keydown", "focusin"];
		for (const signal of signals) frame.addEventListener(signal, wake);
		return () => {
			clearTimeout(timer);
			for (const signal of signals) frame.removeEventListener(signal, wake);
		};
	}, [full, playing]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const video = videoRef.current;
			const target = event.target as HTMLElement;
			if (!video || event.metaKey || event.ctrlKey || event.altKey) return;
			if (target.closest("input:not([type=range]), textarea, select")) return;
			const key = event.key.toLowerCase();
			const onSlider = target instanceof HTMLInputElement;
			if ((key === " " || key === "enter") && target.closest("button, a"))
				return;
			const at = nextSeek.current ?? video.currentTime;
			const step = SPEEDS.indexOf(video.playbackRate);
			if (key === " " || key === "k") toggle();
			else if (key === "arrowleft" && !onSlider) seek(at - 5);
			else if (key === "arrowright" && !onSlider) seek(at + 5);
			else if (key === "j") seek(at - 10);
			else if (key === "l") seek(at + 10);
			else if (key === "m") toggleMuted();
			else if (key === "f") toggleFull();
			else if (key === "c" && captionsUrl) toggleCaptions();
			else if (key === ">") changeSpeed(SPEEDS[step + 1] ?? 2);
			else if (key === "<") changeSpeed(SPEEDS[Math.max(0, step - 1)] ?? 1);
			else if (/^[0-9]$/.test(key)) seek((video.duration * Number(key)) / 10);
			else return;
			event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		captionsUrl,
		changeSpeed,
		seek,
		toggle,
		toggleCaptions,
		toggleFull,
		toggleMuted,
	]);

	useEffect(() => {
		if (!playing) return;
		let request = 0;
		const tick = () => {
			const video = videoRef.current;
			if (video && !video.seeking) setTime(video.currentTime);
			request = requestAnimationFrame(tick);
		};
		request = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(request);
	}, [playing]);

	useEffect(() => {
		if (!loading) return;
		const giveUp = setTimeout(() => engineRef.current?.retry(), 20_000);
		return () => clearTimeout(giveUp);
	}, [loading]);

	const share = (seconds: number) =>
		duration ? `${Math.min(100, (seconds / duration) * 100)}%` : "0%";
	const showCaption = captionsOn && captionsUrl !== null;

	return (
		<section
			ref={frameRef}
			className={styles.player}
			data-full={full || undefined}
			data-idle={idle || undefined}
			aria-label={`Video player: ${title}`}
		>
			<div className={styles.picture} data-empty={poster ? undefined : ""}>
				<video
					ref={videoRef}
					className={styles.video}
					data-started={started || undefined}
					crossOrigin="anonymous"
					playsInline
					preload="auto"
					poster={poster ?? undefined}
					onClick={toggle}
					onDoubleClick={toggleFull}
					onPlay={() => {
						setPlaying(true);
						setEnded(false);
					}}
					onPause={() => setPlaying(false)}
					onPlaying={() => {
						setStarted(true);
						setLoading(false);
						setFailed(false);
					}}
					onWaiting={() => setLoading(true)}
					onCanPlay={() => setLoading(false)}
					onSeeked={(event) => {
						setLoading(false);
						const target = nextSeek.current;
						nextSeek.current = null;
						if (target !== null) event.currentTarget.currentTime = target;
					}}
					onTimeUpdate={(event) => {
						const video = event.currentTarget;
						if (video.currentTime > 0) events.current.onTime(video.currentTime);
					}}
					onDurationChange={(event) => {
						const { duration } = event.currentTarget;
						if (Number.isFinite(duration)) setDuration(duration);
					}}
					onProgress={(event) => {
						const { buffered, currentTime } = event.currentTarget;
						for (let index = 0; index < buffered.length; index++) {
							if (
								buffered.start(index) <= currentTime + 0.5 &&
								buffered.end(index) >= currentTime
							)
								setBuffered(buffered.end(index));
						}
					}}
					onVolumeChange={(event) => {
						setMuted(event.currentTarget.muted);
						if (!event.currentTarget.muted) setStartedSilently(false);
					}}
					onEnded={() => {
						setEnded(true);
						events.current.onEnded();
					}}
				>
					<track
						kind="captions"
						label="Captions"
						src={captionsUrl ?? undefined}
					/>
				</video>
				{!started && !playing && !failed && (
					<button
						type="button"
						className={styles.start}
						onClick={play}
						aria-label={`Play ${title}`}
					>
						<Icon name="play" size={34} />
					</button>
				)}
				{failed && (
					<div className={styles.failed} role="alert">
						<p>The video stopped loading. Your connection may have dropped.</p>
						<button
							type="button"
							className={styles.retry}
							onClick={() => {
								setFailed(false);
								engineRef.current?.retry();
								play();
							}}
						>
							Try again
						</button>
					</div>
				)}
			</div>

			{showCaption && (
				<p className={styles.caption} aria-live="off">
					{caption}
				</p>
			)}

			<div className={styles.controls}>
				<button
					type="button"
					className={styles.button}
					onClick={toggle}
					aria-label={playing ? "Pause" : ended ? "Play again" : "Play"}
				>
					<Icon name={playing ? "pause" : ended ? "replay" : "play"} />
				</button>
				<span className={styles.time}>
					{clock(time)}
					<span className={styles.total}> / {clock(Math.round(duration))}</span>
				</span>
				<input
					type="range"
					className={styles.seek}
					min={0}
					max={duration || 1}
					step="any"
					value={Math.min(time, duration || 1)}
					onChange={(event) => seek(Number(event.target.value))}
					onKeyDown={(event) => {
						const steps: Record<string, number> = {
							ArrowLeft: -5,
							ArrowDown: -5,
							ArrowRight: 5,
							ArrowUp: 5,
							PageDown: -30,
							PageUp: 30,
						};
						const step = steps[event.key];
						if (step === undefined) return;
						event.preventDefault();
						seek(time + step);
					}}
					aria-label="Position"
					aria-valuetext={`${spoken(time)} of ${spoken(duration)}`}
					data-loading={(loading && playing) || undefined}
					style={
						{
							"--played": share(time),
							"--buffered": share(Math.max(buffered, time)),
						} as CSSProperties
					}
				/>
				{startedSilently && muted ? (
					<button
						type="button"
						className={styles.sound}
						onClick={() => {
							toggleMuted();
							seek(0);
						}}
					>
						Play with sound
					</button>
				) : (
					<button
						type="button"
						className={styles.button}
						onClick={toggleMuted}
						aria-label="Mute"
						aria-pressed={muted}
					>
						<Icon name={muted ? "muted" : "sound"} />
					</button>
				)}
				{captionsUrl && (
					<button
						type="button"
						className={styles.button}
						onClick={toggleCaptions}
						aria-label="Captions"
						aria-pressed={captionsOn}
					>
						<Icon name="captions" />
					</button>
				)}
				<select
					className={styles.speed}
					value={speed}
					onChange={(event) => changeSpeed(Number(event.target.value))}
					aria-label="Speed"
				>
					{SPEEDS.map((value) => (
						<option key={value} value={value}>
							{value}×
						</option>
					))}
				</select>
				<button
					type="button"
					className={styles.button}
					onClick={toggleFull}
					aria-label={full ? "Leave full screen" : "Full screen"}
				>
					<Icon name={full ? "shrink" : "expand"} />
				</button>
			</div>
		</section>
	);
}
