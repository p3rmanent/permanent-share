import type HlsType from "hls.js";

export type Source = { hlsUrl: string | null; mp4Url: string | null };

type Mode = "native" | "hls" | "mp4";

const BUFFER_BEFORE_PLAY = 8;
const BUFFER_WHILE_PLAYING = 60;
const RECOVERY_WINDOW = 60_000;
const EXPIRED = new Set([401, 403, 410]);

// Chrome also claims to play HLS by itself, but only Safari does it well.
const playsHlsNatively = () =>
	"WebKitPlaybackTargetAvailabilityEvent" in window &&
	document
		.createElement("video")
		.canPlayType("application/vnd.apple.mpegurl") !== "";

const hlsModule =
	typeof window !== "undefined" && !playsHlsNatively()
		? import("hls.js").catch(() => null)
		: null;

function expectedBitsPerSecond() {
	const { connection } = navigator as Navigator & {
		connection?: { downlink?: number; saveData?: boolean };
	};
	if (connection?.saveData) return 800_000;
	return connection?.downlink ? connection.downlink * 800_000 : 5_000_000;
}

function lastFrame(video: HTMLVideoElement) {
	if (!video.videoWidth || video.readyState < 2) return null;
	try {
		const canvas = document.createElement("canvas");
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		canvas.getContext("2d")?.drawImage(video, 0, 0);
		return canvas.toDataURL("image/jpeg", 0.9);
	} catch {
		return null;
	}
}

export class PlayerEngine {
	#video: HTMLVideoElement;
	#source: Source;
	#onFailed: () => void;
	#mode: Mode;
	#hls: HlsType | null = null;
	#recoveries: number[] = [];
	#loads = 0;
	#wantsToPlay = false;
	#position = 0;
	#bandwidth = 0;
	#cleanup = new AbortController();

	constructor(
		video: HTMLVideoElement,
		source: Source,
		onFailed: () => void,
		startAt = 0,
	) {
		this.#video = video;
		this.#source = source;
		this.#onFailed = onFailed;
		this.#mode = !source.hlsUrl ? "mp4" : playsHlsNatively() ? "native" : "hls";
		const { signal } = this.#cleanup;
		video.addEventListener("play", () => this.#bufferAhead(), { signal });
		video.addEventListener(
			"error",
			() => {
				if (this.#mode !== "hls") this.#recover();
			},
			{ signal },
		);
		this.#load(startAt);
	}

	play() {
		this.#wantsToPlay = true;
		return this.#video.play();
	}

	pause() {
		this.#wantsToPlay = false;
		this.#video.pause();
	}

	retry() {
		this.#recoveries = [];
		this.#recover();
	}

	destroy() {
		this.#loads++;
		this.#cleanup.abort();
		this.#hls?.destroy();
		this.#hls = null;
		this.#video.removeAttribute("src");
		this.#video.load();
	}

	#bufferAhead() {
		if (this.#hls) this.#hls.config.maxBufferLength = BUFFER_WHILE_PLAYING;
	}

	#recover() {
		const now = Date.now();
		this.#recoveries = this.#recoveries.filter(
			(time) => now - time < RECOVERY_WINDOW,
		);
		if (this.#recoveries.length >= 3) {
			this.#onFailed();
			return;
		}
		if (this.#recoveries.length === 2 && this.#source.mp4Url) {
			this.#mode = "mp4";
		}
		this.#recoveries.push(now);

		const video = this.#video;
		const frame = lastFrame(video);
		if (frame && video.currentTime > 0) video.poster = frame;
		if (video.currentTime > 0) {
			this.#position = video.currentTime;
			this.#wantsToPlay = !video.paused;
		}
		this.#load(this.#position);
	}

	async #load(position: number) {
		const video = this.#video;
		const load = ++this.#loads;
		this.#position = position;
		const rate = video.playbackRate;
		const resume = () => {
			video.playbackRate = rate;
			if (this.#wantsToPlay) video.play().catch(() => {});
		};
		this.#hls?.destroy();
		this.#hls = null;

		const { hlsUrl, mp4Url } = this.#source;
		if (this.#mode !== "hls" || !hlsUrl) {
			const url = this.#mode === "mp4" ? mp4Url : hlsUrl;
			if (!url) {
				this.#onFailed();
				return;
			}
			video.src = url;
			if (position > 0) {
				video.addEventListener(
					"loadedmetadata",
					() => {
						if (load === this.#loads) video.currentTime = position;
					},
					{ once: true, signal: this.#cleanup.signal },
				);
			}
			resume();
			return;
		}

		const Hls = (await hlsModule)?.default;
		if (load !== this.#loads) return;
		if (!Hls?.isSupported()) {
			this.#mode = mp4Url ? "mp4" : "native";
			this.#load(position);
			return;
		}
		const estimate = this.#bandwidth || expectedBitsPerSecond();
		const hls = new Hls({
			startPosition: position > 0 ? position : -1,
			startLevel: -1,
			testBandwidth: false,
			abrEwmaDefaultEstimate: estimate,
			abrEwmaDefaultEstimateMax: estimate,
			capLevelToPlayerSize: true,
			maxBufferLength: this.#wantsToPlay
				? BUFFER_WHILE_PLAYING
				: BUFFER_BEFORE_PLAY,
			backBufferLength: 60,
			subtitleTrackController: undefined,
			subtitleStreamController: undefined,
			timelineController: undefined,
			fragLoadPolicy: {
				default: {
					maxTimeToFirstByteMs: 5000,
					maxLoadTimeMs: 60_000,
					timeoutRetry: {
						maxNumRetry: 4,
						retryDelayMs: 0,
						maxRetryDelayMs: 0,
					},
					errorRetry: {
						maxNumRetry: 6,
						retryDelayMs: 500,
						maxRetryDelayMs: 8000,
					},
				},
			},
		});
		this.#hls = hls;
		hls.on(Hls.Events.FRAG_BUFFERED, () => {
			this.#bandwidth = hls.bandwidthEstimate;
		});
		let mediaRecovered = false;
		hls.on(Hls.Events.ERROR, (_event, data) => {
			if (EXPIRED.has(data.response?.code ?? 0)) {
				this.#recover();
			} else if (data.fatal && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
				if (mediaRecovered) this.#recover();
				else hls.recoverMediaError();
				mediaRecovered = true;
			} else if (data.fatal) {
				this.#recover();
			}
		});
		hls.loadSource(hlsUrl);
		hls.attachMedia(video);
		resume();
	}
}
