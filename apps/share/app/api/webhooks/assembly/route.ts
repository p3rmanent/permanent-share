import { after } from "next/server";
import { SIGNATURE_HEADER, verifySignature } from "@/lib/assembly";
import { readJson } from "@/lib/http";
import { receiveTranscript } from "@/lib/transcripts";

export async function POST(request: Request) {
	const assetId = new URL(request.url).searchParams.get("asset") ?? "";
	if (
		!/^[0-9a-f]{24}$/.test(assetId) ||
		!verifySignature(assetId, request.headers.get(SIGNATURE_HEADER))
	) {
		return new Response(null, { status: 401 });
	}
	const { transcript_id: transcriptId } = await readJson(request);
	if (typeof transcriptId !== "string" || !/^[\w-]{8,64}$/.test(transcriptId)) {
		return new Response(null, { status: 400 });
	}
	after(() =>
		receiveTranscript(assetId, transcriptId).catch((error) =>
			console.error(`Transcript for ${assetId}: ${error}`),
		),
	);
	return new Response(null, { status: 200 });
}
