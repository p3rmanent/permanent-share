import { execFileSync } from "node:child_process";
import { createReadStream, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { cutVideo } from "../lib/cut.ts";

const minutes = Number(process.argv[2] ?? 20);
const fps = Number(process.argv[3] ?? 30);
const folder = mkdtempSync(join(tmpdir(), "trim-speed-"));
const minute = join(folder, "minute.mp4");
const file = join(folder, "source.mp4");
const ffmpeg = (...args) =>
	execFileSync(ffmpegPath, ["-loglevel", "error", "-y", ...args]);

ffmpeg(
	...["-f", "lavfi", "-i", `testsrc2=s=2560x1440:r=${fps}:d=60`],
	...["-f", "lavfi", "-i", "sine=f=440:r=48000:d=60"],
	...["-c:v", "libx264", "-preset", "ultrafast", "-crf", "24"],
	...["-pix_fmt", "yuv420p", "-c:a", "aac", minute],
);
ffmpeg(
	...["-stream_loop", String(minutes), "-i", minute, "-c", "copy"],
	...["-movflags", "+faststart", file],
);
const { size } = statSync(file);
const server = createServer((request, response) => {
	const start = Number(/bytes=(\d+)-/.exec(request.headers.range ?? "")?.[1]);
	if (start >= size) return response.writeHead(416).end();
	response.writeHead(206, {
		"Content-Length": size - start,
		"Content-Range": `bytes ${start}-${size - 1}/${size}`,
	});
	createReadStream(file, { start }).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

const started = Date.now();
const { output } = await cutVideo({
	ffmpegPath,
	sourceUrl: `http://127.0.0.1:${server.address().port}/video.mp4`,
	range: { start: 30.5, end: 30.5 + minutes * 60 },
	signal: AbortSignal.timeout(3_000_000),
});
let bytes = 0;
for await (const chunk of output) bytes += chunk.byteLength;
const seconds = (Date.now() - started) / 1000;
console.log(
	`Cut ${minutes} minutes of 1440p at ${fps} fps in ${seconds.toFixed(0)} s. Source ${(size / 1e6).toFixed(0)} MB, result ${(bytes / 1e6).toFixed(0)} MB. Node used ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB.`,
);
server.closeAllConnections();
server.close();
rmSync(folder, { recursive: true, force: true });
