import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { openRangeProxy } from "./range-proxy.ts";

export type CutRange = { start: number; end: number };

// Long cuts use less work per frame, so 20 minutes of 1440p also fit into one
// function run on a single CPU. The file is larger but stays as sharp.
const LONG_SECONDS = 5 * 60;
const VERY_LONG_SECONDS = 10 * 60;

const DONE = /^out_time_us=(\d+)$/;

export async function cutVideo(options: {
	ffmpegPath: string;
	sourceUrl: string;
	range: CutRange;
	signal: AbortSignal;
	onProgress?: (seconds: number) => void;
}) {
	const { range, signal } = options;
	const length = range.end - range.start;
	const long = length > LONG_SECONDS;
	const proxy = await openRangeProxy(options.sourceUrl);
	const child = spawn(
		options.ffmpegPath,
		[
			"-hide_banner",
			"-nostdin",
			"-loglevel",
			"error",
			"-xerror",
			"-progress",
			"pipe:3",
			"-ss",
			range.start.toFixed(3),
			"-i",
			proxy.url,
			"-t",
			length.toFixed(3),
			"-map",
			"0:v:0",
			"-map",
			"0:a:0?",
			"-map_metadata",
			"-1",
			"-map_chapters",
			"-1",
			"-c:v",
			"libx264",
			"-preset",
			long ? "ultrafast" : "superfast",
			"-crf",
			"18",
			...(length > VERY_LONG_SECONDS ? ["-fpsmax", "30"] : []),
			"-pix_fmt",
			"yuv420p",
			"-g",
			"120",
			"-c:a",
			"aac",
			"-b:a",
			"192k",
			"-movflags",
			"+frag_keyframe+delay_moov+default_base_moof",
			"-f",
			"mp4",
			"pipe:1",
		],
		{ stdio: ["ignore", "pipe", "pipe", "pipe"], signal },
	);
	let seconds = 0;
	let errors = "";
	child.stderr?.on("data", (data: Buffer) => {
		errors = (errors + data).slice(-2000);
	});
	const progress = child.stdio[3] as NodeJS.ReadableStream;
	createInterface({ input: progress }).on("line", (line) => {
		const done = DONE.exec(line)?.[1];
		if (!done) return;
		seconds = Number(done) / 1e6;
		options.onProgress?.(seconds);
	});
	const finished = new Promise<void>((resolve, reject) => {
		child.on("error", reject);
		child.on("close", (code) =>
			code === 0
				? resolve()
				: reject(new Error(`ffmpeg ended with ${code}: ${errors}`)),
		);
	}).finally(() => proxy.close());
	finished.catch(() => {});

	async function* output() {
		if (!child.stdout) throw new Error("ffmpeg has no output");
		for await (const chunk of child.stdout) yield chunk as Uint8Array;
		// The stream also ends when ffmpeg fails, so the upload must not
		// complete before the exit code is known.
		await finished;
		if (seconds < length - 1) {
			throw new Error(`Only ${seconds} of ${length} seconds were cut`);
		}
	}

	return { output: output(), stop: () => child.kill("SIGKILL") };
}
