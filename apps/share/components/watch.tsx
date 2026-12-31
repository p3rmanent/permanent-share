"use client";

import {
	type CSSProperties,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { Player, type PlayerHandle } from "@/components/player";
import { Person } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import { Transcript, useTranscript } from "@/components/watch-transcript";
import type { PublicVideo } from "@/lib/public-video";
import { lineAt } from "@/lib/transcript-view";
import styles from "./watch.module.css";
import { WatchNotice } from "./watch-notice";

type Props = {
	id: string;
	url: string;
	initial: PublicVideo;
	owner: string;
	date: { iso: string; text: string };
	talk: { href: string; label: string } | null;
};

const LONG_WAIT = 3 * 60_000;

const nextCheck = (waited: number) =>
	waited < 2 * 60_000 ? 2000 : waited < 15 * 60_000 ? 5000 : 30_000;

async function fetchState(id: string): Promise<PublicVideo | null> {
	const response = await fetch(`/api/videos/${id}/state`, {
		signal: AbortSignal.timeout(10_000),
	}).catch(() => null);
	if (!response?.ok) return null;
	return response.json().catch(() => null);
}

export function Watch({ id, url, initial, owner, date, talk }: Props) {
	const [video, setVideo] = useState(initial);
	const [slow, setSlow] = useState(false);
	const [line, setLine] = useState(-1);
	const [finished, setFinished] = useState(false);
	const player = useRef<PlayerHandle>(null);
	const stage = useRef<HTMLDivElement>(null);
	const waiting = video.state === "waiting" || video.state === "processing";
	const ready = video.state === "ready";
	const transcript = useTranscript(id, ready);
	const lines = transcript?.status === "ready" ? transcript.lines : null;

	useEffect(() => {
		if (!waiting) return;
		const since = Date.now();
		let timer: ReturnType<typeof setTimeout>;
		let stopped = false;
		const check = async () => {
			const next = await fetchState(id);
			if (stopped) return;
			if (next) setVideo(next);
			const waited = Date.now() - since;
			setSlow(waited > LONG_WAIT);
			timer = setTimeout(check, document.hidden ? 30_000 : nextCheck(waited));
		};
		const checkNow = () => {
			if (document.hidden) return;
			clearTimeout(timer);
			check();
		};
		timer = setTimeout(check, 1000);
		document.addEventListener("visibilitychange", checkNow);
		return () => {
			stopped = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", checkNow);
		};
	}, [id, waiting]);

	useEffect(() => {
		if (video.title) document.title = `${video.title} · Permanent`;
	}, [video.title]);

	const onUnplayable = useCallback(async () => {
		const next = await fetchState(id);
		if (!next) return false;
		const changed =
			next.state !== "ready" ||
			next.hlsUrl !== video.hlsUrl ||
			next.mp4Url !== video.mp4Url;
		if (changed) setVideo(next);
		return changed;
	}, [id, video.hlsUrl, video.mp4Url]);

	const onTime = useCallback(
		(seconds: number) => setLine(lines ? lineAt(lines, seconds) : -1),
		[lines],
	);

	const jump = (seconds: number) => {
		player.current?.jumpTo(seconds);
		const top = stage.current?.getBoundingClientRect().top ?? 0;
		if (top < 0) {
			stage.current?.scrollIntoView({
				behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
					? "auto"
					: "smooth",
			});
		}
	};

	if (video.state === "deleted" || video.state === "failed") {
		return (
			<WatchNotice state={video.state} title={video.title} owner={owner} />
		);
	}

	const ratio =
		video.width && video.height ? video.width / video.height : 16 / 9;

	return (
		<main className={styles.page} style={{ "--ratio": ratio } as CSSProperties}>
			<div ref={stage} className={styles.stage}>
				{ready ? (
					<Player
						key={video.hlsUrl ?? video.mp4Url}
						ref={player}
						title={video.title ?? "Video"}
						hlsUrl={video.hlsUrl}
						mp4Url={video.mp4Url}
						posterUrl={video.posterUrl}
						captionsUrl={lines ? `/api/videos/${id}/captions.vtt` : null}
						autoStart={initial.state !== "ready"}
						onTime={onTime}
						onEnded={() => setFinished(true)}
						onUnplayable={onUnplayable}
					/>
				) : (
					<output className={styles.waiting}>
						<span className={styles.pulse} aria-hidden="true">
							<i />
							<i />
							<i />
						</span>
						<p className={styles.waitingTitle}>Almost ready</p>
						<p className={styles.waitingText}>
							{slow
								? `This is taking longer than usual. You can keep this page open, or ask ${owner} about it.`
								: "The video appears here by itself. No need to refresh."}
						</p>
					</output>
				)}
			</div>
			<div className={styles.about}>
				<div>
					<h1 className={styles.title}>{video.title}</h1>
					<p className={styles.meta}>
						<Person name={owner} />
						<span aria-hidden="true">·</span>
						<time dateTime={date.iso}>{date.text}</time>
					</p>
				</div>
				<div className={styles.actions}>
					<CopyButton text={url} label="Copy link" />
					{talk && finished && (
						<a className={styles.talk} href={talk.href}>
							{talk.label}
						</a>
					)}
				</div>
			</div>
			{lines && <Transcript lines={lines} current={line} onJump={jump} />}
			{transcript?.status === "working" && (
				<p className={styles.soon}>The transcript will appear here shortly.</p>
			)}
		</main>
	);
}
