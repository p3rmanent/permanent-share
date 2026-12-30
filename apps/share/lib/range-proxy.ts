import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const ATTEMPTS = 8;
const STALL_MS = 15_000;

// ffmpeg reads the video through this local server because a stalled or
// dropped connection to the video host is then resumed at the same byte,
// instead of ending the cut early.
export async function openRangeProxy(sourceUrl: string) {
	const stop = new AbortController();
	const server = createServer(async (request, response) => {
		const wanted = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
		let position = Number(wanted?.[1] ?? 0);
		const last = wanted?.[2] ? Number(wanted[2]) : null;
		let failures = 0;
		const closed = new AbortController();
		response.on("close", () => closed.abort());
		while (!closed.signal.aborted && !stop.signal.aborted) {
			const stalled = new AbortController();
			let timer = setTimeout(() => stalled.abort(), STALL_MS);
			try {
				const source = await fetch(sourceUrl, {
					headers: { Range: `bytes=${position}-${last ?? ""}` },
					signal: AbortSignal.any([closed.signal, stop.signal, stalled.signal]),
				});
				if (source.status === 416) {
					response.writeHead(416).end();
					return;
				}
				if (source.status !== 206 || !source.body) {
					await source.body?.cancel();
					if ([401, 403, 404, 410].includes(source.status)) failures = ATTEMPTS;
					throw new Error(`The video host answered ${source.status}`);
				}
				if (!response.headersSent) {
					response.writeHead(wanted ? 206 : 200, {
						"Accept-Ranges": "bytes",
						"Content-Type": "video/mp4",
						"Content-Length": source.headers.get("content-length") ?? "",
						...(wanted && {
							"Content-Range": source.headers.get("content-range") ?? "",
						}),
					});
				}
				const body = source.body as unknown as AsyncIterable<Uint8Array>;
				for await (const chunk of body) {
					clearTimeout(timer);
					position += chunk.byteLength;
					failures = 0;
					if (!response.write(chunk)) {
						await once(response, "drain", { signal: closed.signal });
					}
					timer = setTimeout(() => stalled.abort(), STALL_MS);
				}
				response.end();
				return;
			} catch {
				failures += 1;
				if (failures >= ATTEMPTS) {
					response.destroy();
					return;
				}
				await new Promise((resolve) => setTimeout(resolve, 250 * failures));
			} finally {
				clearTimeout(timer);
			}
		}
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve()),
	);
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/video.mp4`,
		close() {
			stop.abort();
			server.closeAllConnections();
			server.close();
		},
	};
}
