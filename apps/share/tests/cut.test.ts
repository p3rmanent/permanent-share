import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import { cutVideo } from "../lib/cut.ts";

const run = promisify(execFile);
const ffmpeg = ffmpegPath as unknown as string;
const LENGTH = 24;
let folder = "";
let sourceUrl = "";
let dropAfter = Number.POSITIVE_INFINITY;
let drops = 0;
let gone = false;
let closeServer = () => {};

// White square and beep for the first 100 ms of every second, on frames whose
// brightness rises with the second, so both the position and the sync show.
before(async () => {
	folder = await mkdtemp(join(tmpdir(), "cut-"));
	const file = join(folder, "source.mp4");
	await run(ffmpeg, [
		"-loglevel",
		"error",
		"-f",
		"lavfi",
		"-i",
		`color=black:s=640x360:r=30:d=${LENGTH}`,
		"-f",
		"lavfi",
		"-i",
		`aevalsrc='if(lt(mod(t,1),0.1),0.5*sin(2*PI*1000*t),0)':s=48000:d=${LENGTH}`,
		"-vf",
		"noise=alls=20:allf=t,drawbox=color=white:t=fill:enable='lt(mod(t+0.0001,1),0.1)'",
		"-c:v",
		"libx264",
		"-preset",
		"ultrafast",
		"-g",
		"250",
		"-c:a",
		"aac",
		"-movflags",
		"+faststart",
		file,
	]);
	const { size } = await stat(file);
	const server = createServer((request, response) => {
		if (gone) return void response.writeHead(404).end();
		const start = Number(
			/bytes=(\d+)-/.exec(request.headers.range ?? "")?.[1] ?? 0,
		);
		if (start >= size) return void response.writeHead(416).end();
		response.writeHead(206, {
			"Content-Length": size - start,
			"Content-Range": `bytes ${start}-${size - 1}/${size}`,
		});
		let sent = 0;
		const stream = createReadStream(file, { start });
		stream.on("data", (chunk) => {
			sent += chunk.length;
			if (sent > dropAfter && drops > 0) {
				drops -= 1;
				stream.destroy();
				response.destroy();
				return;
			}
			response.write(chunk);
		});
		stream.on("end", () => response.end());
		response.on("close", () => stream.destroy());
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	sourceUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/video.mp4`;
	closeServer = () => {
		server.closeAllConnections();
		server.close();
	};
});

after(async () => {
	closeServer();
	await rm(folder, { recursive: true, force: true });
});

async function cut(start: number, end: number, name: string) {
	const file = join(folder, name);
	const { output } = await cutVideo({
		ffmpegPath: ffmpeg,
		sourceUrl,
		range: { start, end },
		signal: AbortSignal.timeout(60_000),
	});
	await pipeline(output, createWriteStream(file));
	return file;
}

async function firstFlashAndBeep(file: string) {
	const { stderr } = await run(ffmpeg, [
		"-i",
		file,
		"-vf",
		"negate,blackdetect=d=0.05:pix_th=0.2",
		"-af",
		"silencedetect=n=-30dB:d=0.3",
		"-f",
		"null",
		"-",
	]);
	const flashes = [...stderr.matchAll(/black_start:([\d.]+)/g)].map((m) =>
		Number(m[1]),
	);
	const beeps = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) =>
		Number(m[1]),
	);
	const time = /time=(\d+):(\d+):([\d.]+)(?![\s\S]*time=)/.exec(stderr);
	const length = Number(time?.[2]) * 60 + Number(time?.[3]);
	return { flashes, beeps, length };
}

test("a cut starts and ends where asked, with sound in sync", async () => {
	const file = await cut(7.35, 21.85, "exact.mp4");
	const { flashes, beeps, length } = await firstFlashAndBeep(file);
	assert.ok(Math.abs(length - 14.5) < 0.1, `length ${length}`);
	assert.equal(flashes.length, 14);
	for (const [index, flash] of flashes.entries()) {
		assert.ok(Math.abs(flash - (0.65 + index)) < 0.05, `flash ${flash}`);
		const beep = beeps[index] ?? 0;
		assert.ok(Math.abs(flash - beep) < 0.06, `flash ${flash}, beep ${beep}`);
	}
});

test("dropped connections do not shorten the cut", async () => {
	dropAfter = 200_000;
	drops = 5;
	const { length } = await firstFlashAndBeep(await cut(1, 23, "drops.mp4"));
	assert.equal(drops, 0);
	dropAfter = Number.POSITIVE_INFINITY;
	assert.ok(Math.abs(length - 22) < 0.1, `length ${length}`);
});

test("a source that is gone fails instead of giving an empty video", async () => {
	gone = true;
	await assert.rejects(cut(1, 5, "gone.mp4"));
	gone = false;
});
