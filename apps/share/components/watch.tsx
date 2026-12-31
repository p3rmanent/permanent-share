"use client";

import {
	type CSSProperties,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { Player, type PlayerHandle } from "@/components/player";
import { RenameDialog } from "@/components/rename-dialog";
import { Person } from "@/components/ui/avatar";
import { CopyButton } from "@/components/ui/copy-button";
import ui from "@/components/ui/ui.module.css";
import { Transcript, useTranscript } from "@/components/watch-transcript";
import { brand } from "@/lib/brand";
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

const TITLE_CHECKS = 8;

const nextCheck = (waited: number) =>
	waited < 2 * 60_000 ? 2000 : waited < 15 * 60_000 ? 5000 : 30_000;

async function fetchState(id: string): Promise<PublicVideo | null> {
	const response = await fetch(`/api/videos/${id}/state`, {
		signal: AbortSignal.timeout(10_000),
	}).catch(() => null);
	if (!response?.ok) return null;
	return response.json().catch(() => null);
}

async function fetchSignedIn(): Promise<boolean> {
	const response = await fetch("/api/me").catch(() => null);
	const answer = response?.ok ? await response.json().catch(() => null) : null;
	return answer?.signedIn === true;
}

export function Watch({ id, url, initial, owner, date, talk }: Props) {
	const [video, setVideo] = useState(initial);
	const [slow, setSlow] = useState(false);
	const [line, setLine] = useState(-1);
	const [finished, setFinished] = useState(false);
	const [signedIn, setSignedIn] = useState(false);
	const [renaming, setRenaming] = useState(false);
	const written = useRef(false);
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
		fetchSignedIn().then(setSignedIn);
	}, []);

	const transcriptStatus = transcript?.status;
	useEffect(() => {
		if (transcriptStatus === "working" || transcriptStatus === "none") {
			written.current = true;
		}
		if (transcriptStatus !== "ready" || !written.current) return;
		let checks = 0;
		const timer = setInterval(async () => {
			if (++checks >= TITLE_CHECKS) clearInterval(timer);
			const next = await fetchState(id);
			if (next?.title) setVideo((now) => ({ ...now, title: next.title }));
		}, 3000);
		return () => clearInterval(timer);
	}, [id, transcriptStatus]);

	useEffect(() => {
		if (video.title) document.title = `${video.title} · ${brand.company}`;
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
					<div className={styles.heading}>
						<h1 className={styles.title}>{video.title}</h1>
						{signedIn && (
							<button
								type="button"
								className={`${ui.icon} ${styles.rename}`}
								aria-label="Rename video"
								title="Rename"
								onClick={() => setRenaming(true)}
							>
								<svg
									width="16"
									height="16"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<path d="M10.5 3.5 12.5 5.5 5.5 12.5 3 13 3.5 10.5Z" />
								</svg>
							</button>
						)}
					</div>
					{renaming && (
						<RenameDialog
							id={id}
							title={video.title ?? ""}
							onRenamed={(title) => setVideo((now) => ({ ...now, title }))}
							onClose={() => setRenaming(false)}
						/>
					)}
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
			<Transcript transcript={transcript} current={line} onJump={jump} />
		</main>
	);
}
