import { parseArgs } from "node:util";
import * as playwright from "playwright";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		browser: { type: "string", default: "chrome" },
		check: { type: "string", default: "quick" },
		runs: { type: "string", default: "3" },
	},
});
const [url] = positionals;
const kinds = {
	chrome: () =>
		playwright.chromium.launch({ channel: "chrome", args: ["--mute-audio"] }),
	firefox: () =>
		playwright.firefox.launch({
			firefoxUserPrefs: { "media.volume_scale": "0.0" },
		}),
	safari: () => playwright.webkit.launch(),
	iphone: () => playwright.webkit.launch(),
};
const checks = ["quick", "stalls", "slow"];
if (!url || !kinds[values.browser] || !checks.includes(values.check)) {
	console.error(
		`Usage: node scripts/measure-playback.mjs <video address> [--browser ${Object.keys(kinds).join("|")}] [--check ${checks.join("|")}] [--runs 3]
quick   press play and jump, about a minute
stalls  plays the whole video, up to five minutes
slow    Chrome only, a minute at 1.5 Mbit/s with 150 ms delay`,
	);
	process.exit(1);
}
if (values.check === "slow" && values.browser !== "chrome") {
	console.error("The slow connection check needs Chrome");
	process.exit(1);
}

const BROADBAND = { down: 25, up: 10, latency: 20 };
const PHONE = { down: 1.5, up: 0.75, latency: 150 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const middle = (list) =>
	[...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const rows = [];
const report = (check, value, target, pass) =>
	rows.push({ check, measured: value, target, result: pass ? "ok" : "MISSED" });

async function open(browser, connection) {
	const context = await browser.newContext(
		values.browser === "iphone"
			? playwright.devices["iPhone 15"]
			: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
	);
	await context.addInitScript(() => {
		const { play } = HTMLMediaElement.prototype;
		HTMLMediaElement.prototype.play = function () {
			this.volume = 0;
			return play.call(this);
		};
	});
	const page = await context.newPage();
	if (values.browser === "chrome") {
		const session = await context.newCDPSession(page);
		await session.send("Network.enable");
		await session.send("Network.emulateNetworkConditions", {
			offline: false,
			latency: connection.latency,
			downloadThroughput: (connection.down * 1e6) / 8,
			uploadThroughput: (connection.up * 1e6) / 8,
		});
	}
	await page.addInitScript(() => {
		window.measured = { stalls: 0, stalledMs: 0, sizes: [], since: 0 };
		const watch = () => {
			const video = document.querySelector("video");
			if (!video) return requestAnimationFrame(watch);
			const { measured } = window;
			video.addEventListener("waiting", () => {
				if (video.seeking || measured.jumping || !measured.moving) return;
				measured.stalls++;
				measured.since = performance.now();
			});
			video.addEventListener("playing", () => {
				if (measured.since)
					measured.stalledMs += performance.now() - measured.since;
				measured.since = 0;
			});
			video.addEventListener("resize", () =>
				measured.sizes.push(
					`${video.videoHeight}p at ${Math.round(video.currentTime)} s`,
				),
			);
		};
		watch();
	});
	const started = Date.now();
	const response = await page.goto(url, { waitUntil: "commit" });
	const answered = Date.now() - started;
	if (!response?.ok())
		throw new Error(`The page answered ${response?.status()}`);
	return { context, page, answered };
}

const pressPlay = (page) =>
	page.evaluate(
		() =>
			new Promise((resolve, reject) => {
				const video = document.querySelector("video");
				const pressed = performance.now();
				const give = setTimeout(() => reject(new Error("No picture")), 30_000);
				let first = null;
				const frame = (_now, data) => {
					first ??= data.mediaTime;
					if (video.paused || data.mediaTime <= first) {
						video.requestVideoFrameCallback(frame);
						return;
					}
					clearTimeout(give);
					window.measured.moving = true;
					resolve(performance.now() - pressed);
				};
				video.requestVideoFrameCallback(frame);
				document.querySelector("section button[aria-label^=Play]").click();
			}),
	);

const jump = (page, share) =>
	page.evaluate(
		(share) =>
			new Promise((resolve, reject) => {
				const video = document.querySelector("video");
				const slider = document.querySelector("input[type=range]");
				const target = video.duration * share;
				const give = setTimeout(() => reject(new Error("No picture")), 30_000);
				window.measured.jumping = true;
				video.requestVideoFrameCallback((_now, before) => {
					const pressed = performance.now();
					const frame = (_now, data) => {
						if (
							video.seeking ||
							Math.abs(data.mediaTime - before.mediaTime) < 5
						) {
							video.requestVideoFrameCallback(frame);
							return;
						}
						clearTimeout(give);
						window.measured.jumping = false;
						resolve(performance.now() - pressed);
					};
					video.requestVideoFrameCallback(frame);
					Object.getOwnPropertyDescriptor(
						HTMLInputElement.prototype,
						"value",
					).set.call(slider, String(target));
					slider.dispatchEvent(new Event("input", { bubbles: true }));
				});
			}),
		share,
	);

const status = (page) =>
	page.evaluate(() => {
		const video = document.querySelector("video");
		return {
			...window.measured,
			height: video.videoHeight,
			time: video.currentTime,
			duration: video.duration,
			ended: video.ended,
		};
	});

const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;

async function quick(browser) {
	const answers = [];
	const starts = [];
	const impatient = [];
	const jumps = [];
	for (let run = 0; run < Number(values.runs); run++) {
		const { context, page, answered } = await open(browser, BROADBAND);
		answers.push(answered);
		await page.locator("video").waitFor();
		await sleep(3000);
		starts.push(await pressPlay(page));
		for (const share of [0.62, 0.18, 0.85]) {
			await sleep(1200);
			jumps.push(await jump(page, share));
		}
		const { height } = await status(page);
		await context.close();
		rows.push({ check: `picture, run ${run + 1}`, measured: `${height}p` });

		const eager = await open(browser, BROADBAND);
		await eager.page
			.locator("section button[aria-label^=Play]")
			.first()
			.waitFor();
		await eager.page.waitForFunction(() => {
			const button = document.querySelector("section button[aria-label^=Play]");
			return Object.keys(button).some((key) => key.startsWith("__reactProps"));
		});
		impatient.push(await pressPlay(eager.page));
		await eager.context.close();
	}
	report("page answers", seconds(middle(answers)), "—", true);
	report(
		"press play, 3 s after opening",
		`${seconds(middle(starts))} (slowest ${seconds(Math.max(...starts))})`,
		"under 1 s",
		Math.max(...starts) < 1000,
	);
	report(
		"press play the moment it appears",
		`${seconds(middle(impatient))} (slowest ${seconds(Math.max(...impatient))})`,
		"no target",
		true,
	);
	report(
		`jump, ${jumps.length} times`,
		`${seconds(middle(jumps))} (slowest ${seconds(Math.max(...jumps))})`,
		"under 1 s",
		middle(jumps) < 1000,
	);
}

async function watchFor(browser, connection, limit) {
	const { context, page } = await open(browser, connection);
	await page.locator("video").waitFor();
	await sleep(3000);
	const start = await pressPlay(page);
	const until = Date.now() + limit;
	let now = await status(page);
	while (!now.ended && Date.now() < until) {
		await sleep(1000);
		now = await status(page);
	}
	await context.close();
	return { ...now, start };
}

async function stalls(browser) {
	const seen = await watchFor(browser, BROADBAND, 330_000);
	report(
		`stalls in ${Math.round(seen.time)} s`,
		`${seen.stalls}, ${seconds(seen.stalledMs)} in total`,
		"none",
		seen.stalls === 0 && seen.ended,
	);
	rows.push({ check: "picture", measured: seen.sizes.join(", ") });
}

async function slow(browser) {
	const seen = await watchFor(browser, PHONE, 50_000);
	report(
		`stalls in ${Math.round(seen.time)} s at 1.5 Mbit/s`,
		`${seen.stalls}, ${seconds(seen.stalledMs)} in total`,
		"keeps playing",
		seen.stalls === 0 && seen.time > 40,
	);
	rows.push({ check: "press play", measured: seconds(seen.start) });
	rows.push({ check: "picture", measured: seen.sizes.join(", ") });
}

const browser = await kinds[values.browser]();
try {
	await { quick, stalls, slow }[values.check](browser);
	console.log(`${values.browser}, ${values.check}: ${url}`);
	console.table(rows);
} finally {
	await browser.close();
}
