const PART_BYTES = 8 * 1024 * 1024;
const ATTEMPTS = 5;

export type UploadTarget = { uploadUrl: string; token: string };

export type UploadInfo = {
	durationInSecs: number;
	width?: number;
	height?: number;
};

class RefusedError extends Error {}

async function retry<T>(work: () => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await work();
		} catch (error) {
			if (attempt === ATTEMPTS || error instanceof RefusedError) throw error;
			await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
		}
	}
}

const call = <T>(target: UploadTarget, step: string, body: unknown) =>
	retry(async () => {
		const response = await fetch(`${target.uploadUrl}/${step}`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${target.token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(step === "complete" ? 60_000 : 15_000),
		});
		const json = (await response.json().catch(() => null)) as
			| (T & { code?: string })
			| null;
		if (response.ok && json) return json;
		const message = `Upload ${step} answered ${response.status} ${json?.code ?? ""}`;
		const again =
			response.status >= 500 ||
			response.status === 429 ||
			json?.code === "completion_in_progress";
		throw again ? new Error(message) : new RefusedError(message);
	});

async function* inParts(source: AsyncIterable<Uint8Array>) {
	let chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of source) {
		chunks.push(chunk);
		size += chunk.byteLength;
		if (size >= PART_BYTES) {
			yield Buffer.concat(chunks);
			chunks = [];
			size = 0;
		}
	}
	if (size > 0) yield Buffer.concat(chunks);
}

export async function uploadStream(
	target: UploadTarget,
	source: AsyncIterable<Uint8Array>,
	info: () => UploadInfo,
) {
	const { uploadId } = await call<{ uploadId: string }>(target, "initiate", {
		contentType: "video/mp4",
	});
	const parts: { partNumber: number; etag: string; size: number }[] = [];
	for await (const bytes of inParts(source)) {
		const partNumber = parts.length + 1;
		const { presignedUrl } = await call<{ presignedUrl: string }>(
			target,
			"presign-part",
			{ uploadId, partNumber },
		);
		const etag = await retry(async () => {
			const response = await fetch(presignedUrl, {
				method: "PUT",
				body: bytes,
				signal: AbortSignal.timeout(60_000),
			});
			const value = response.headers.get("etag");
			if (!response.ok || !value) {
				throw new Error(`Part ${partNumber} answered ${response.status}`);
			}
			return value;
		});
		parts.push({ partNumber, etag, size: bytes.byteLength });
	}
	if (parts.length === 0) throw new Error("There was nothing to upload");
	await call(target, "complete", { uploadId, parts, ...info() });
}
