import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Word } from "@/lib/transcripts-text";

const ORIGIN =
	process.env.ASSEMBLY_API_ORIGIN ?? "https://api.eu.assemblyai.com";
const MODEL_ORIGIN =
	process.env.ASSEMBLY_MODEL_ORIGIN ?? "https://llmgw.eu.assemblyai.com";
const MODEL = "claude-haiku-5-5";
export const SIGNATURE_HEADER = "x-permanent-share-signature";

// Without this list, strongly accented English is sometimes detected as another
// language, such as Latin for an Italian accent, and the text is useless.
const EXPECTED_LANGUAGES = ["en", "de", "fr", "it", "es", "pt", "nl"];

export type AssemblyTranscript = {
	id: string;
	status: "queued" | "processing" | "completed" | "error";
	text: string | null;
	words: Word[] | null;
	language_code: string | null;
	error: string | null;
};

export class AssemblyError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(`AssemblyAI answered ${status}: ${message}`);
		this.status = status;
	}
}

function apiKey() {
	const key = process.env.ASSEMBLY_API_KEY;
	if (!key) throw new Error("ASSEMBLY_API_KEY is not set");
	return key;
}

async function assembly<T>(
	method: "GET" | "POST" | "DELETE",
	path: string,
	body?: unknown,
): Promise<T> {
	const response = await fetch(`${ORIGIN}/v2/transcript${path}`, {
		method,
		headers: {
			Authorization: apiKey(),
			...(body === undefined ? {} : { "Content-Type": "application/json" }),
		},
		body: body === undefined ? undefined : JSON.stringify(body),
		cache: "no-store",
		signal: AbortSignal.timeout(20_000),
	});
	const json = (await response.json().catch(() => null)) as
		| (T & { error?: string })
		| null;
	if (!response.ok || !json) {
		throw new AssemblyError(
			response.status,
			(json?.error ?? "no details").slice(0, 300),
		);
	}
	return json;
}

export async function askModel(instructions: string, message: string) {
	const response = await fetch(`${MODEL_ORIGIN}/v1/chat/completions`, {
		method: "POST",
		headers: { Authorization: apiKey(), "Content-Type": "application/json" },
		body: JSON.stringify({
			model: MODEL,
			max_tokens: 1000,
			messages: [
				{ role: "system", content: instructions },
				{ role: "user", content: message },
			],
		}),
		cache: "no-store",
		signal: AbortSignal.timeout(30_000),
	});
	const json = (await response.json().catch(() => null)) as {
		choices?: { message?: { content?: unknown } }[];
		message?: string;
		metadata?: { errors?: string[] };
	} | null;
	if (!response.ok || !json) {
		throw new AssemblyError(
			response.status,
			[json?.message ?? "no details", ...(json?.metadata?.errors ?? [])]
				.join(", ")
				.slice(0, 300),
		);
	}
	return json.choices?.[0]?.message?.content;
}

const signatureFor = (assetId: string) =>
	createHmac("sha256", apiKey()).update(`transcript:${assetId}`).digest("hex");

export function verifySignature(assetId: string, signature: string | null) {
	const expected = Buffer.from(signatureFor(assetId));
	const given = Buffer.from(signature ?? "");
	return given.length === expected.length && timingSafeEqual(given, expected);
}

export const webhooksReachUs = () =>
	process.env.SITE_URL === undefined ||
	process.env.SITE_URL.startsWith("https://");

export function submitTranscript(input: {
	assetId: string;
	audioUrl: string;
	terms: string[];
	origin: string;
}) {
	return assembly<AssemblyTranscript>("POST", "", {
		audio_url: input.audioUrl,
		speech_models: ["assemblyai-stt-3-7", "universal-2"],
		language_detection: true,
		language_detection_options: {
			expected_languages: EXPECTED_LANGUAGES,
			fallback_language: "en",
			on_no_speech_detected: "fallback",
		},
		punctuate: true,
		format_text: true,
		disfluencies: false,
		...(input.terms.length > 0 && { keyterms_prompt: input.terms }),
		...(webhooksReachUs() && {
			webhook_url: `${input.origin}/api/webhooks/assembly?asset=${input.assetId}`,
			webhook_auth_header_name: SIGNATURE_HEADER,
			webhook_auth_header_value: signatureFor(input.assetId),
		}),
	});
}

export const readTranscript = (id: string) =>
	assembly<AssemblyTranscript>("GET", `/${encodeURIComponent(id)}`);

export async function deleteTranscript(id: string) {
	try {
		await assembly("DELETE", `/${encodeURIComponent(id)}`);
	} catch (error) {
		if (!(error instanceof AssemblyError && error.status === 404)) throw error;
	}
}
