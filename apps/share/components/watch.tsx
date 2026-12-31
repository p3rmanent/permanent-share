"use client";

import {
	type CSSProperties,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { Player, type PlayerHandle } from "@/components/player";
import { TitleField } from "@/components/title-field";
import { Person } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Transcript, useTranscript } from "@/components/watch-transcript";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/cn";
import type { PublicVideo } from "@/lib/public-video";
import { lineAt } from "@/lib/transcript-view";
import { useViewer } from "@/lib/viewer";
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

export function Watch({ id, url, initial, owner, date, talk }: Props) {
	const [video, setVideo] = useState(initial);
	const [slow, setSlow] = useState(false);
	const [line, setLine] = useState(-1);
	const [finished, setFinished] = useState(false);
	const signedIn = useViewer()?.signedIn === true;
	const [problem, setProblem] = useState<string | null>(null);
	const renamed = useRef(false);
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
			if (next?.title && !renamed.current) {
				setVideo((now) => ({ ...now, title: next.title }));
			}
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
		<main
			className="mx-auto w-full sm:w-[min(100%-32px,max(560px,(100dvh-232px)*var(--ratio)))] md:w-[min(100%-72px,max(560px,(100dvh-232px)*var(--ratio)))]"
			style={{ "--ratio": ratio } as CSSProperties}
		>
			<div ref={stage} className="scroll-mt-4">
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
					<output className="flex aspect-(--ratio) max-h-[calc(100dvh-120px)] w-full flex-col items-center justify-center rounded-xl bg-card p-6 text-center font-medium max-sm:min-h-55 max-sm:rounded-none">
						<span
							className={cn(styles.pulse, "mb-3.5 flex gap-1")}
							aria-hidden="true"
						>
							<i className="size-1.5 rounded-full bg-focus-core" />
							<i className="size-1.5 rounded-full bg-focus-core" />
							<i className="size-1.5 rounded-full bg-focus-core" />
						</span>
						<p>Almost ready</p>
						<p className="mt-0.5 max-w-[40ch] text-balance text-muted-foreground">
							{slow
								? `This is taking longer than usual. You can keep this page open, or ask ${owner} about it.`
								: "The video appears here by itself. No need to refresh."}
						</p>
					</output>
				)}
			</div>
			<div className="flex items-start justify-between gap-6 pt-5 max-sm:flex-col max-sm:gap-4 max-sm:px-4 max-sm:pt-4">
				<div className="min-w-0">
					<TitleField
						id={id}
						title={video.title ?? ""}
						editable={signedIn}
						onProblem={setProblem}
						onRenamed={(title) => {
							renamed.current = true;
							setVideo((now) => ({ ...now, title }));
						}}
					/>
					<p className="mt-2 flex flex-wrap items-center gap-x-1.5 font-medium text-muted-foreground">
						<Person name={owner} />
						<span aria-hidden="true">·</span>
						<time dateTime={date.iso}>{date.text}</time>
						{problem && (
							<span role="alert" className="text-destructive">
								{problem}
							</span>
						)}
					</p>
				</div>
				<div className="flex shrink-0 flex-wrap gap-2">
					<CopyButton text={url} label="Copy link" />
					{talk && finished && (
						<Button asChild size="lg" className="animate-in fade-in">
							<a href={talk.href}>{talk.label}</a>
						</Button>
					)}
				</div>
			</div>
			<Transcript transcript={transcript} current={line} onJump={jump} />
		</main>
	);
}
