const secretKey = process.env.CAP_SECRET_KEY;
const origin = process.env.CAP_API_ORIGIN ?? "https://cap.so";
const leastDollars = Number(process.env.LEAST_DOLLARS ?? 5);

if (!secretKey) {
	console.error("::error::The secret CAP_SECRET_KEY is not set");
	process.exit(1);
}

async function usage() {
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(`${origin}/api/developer/v1/usage`, {
				headers: { Authorization: `Bearer ${secretKey}` },
				signal: AbortSignal.timeout(20_000),
			});
			if (response.ok) return (await response.json()).data;
			throw new Error(`Cap Infra answered ${response.status}`);
		} catch (error) {
			if (attempt === 4) throw error;
			await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
		}
	}
}

const { availableMicroCredits, standing, upload } = await usage();
const dollars = availableMicroCredits / 100_000;
const problems = [
	standing.state !== "active" &&
		`The account is in "${standing.state}". Playback pauses at ${standing.pausesAt ?? "once"}.`,
	!upload.allowed && `Uploads are not allowed: ${upload.reason}.`,
	!(dollars >= leastDollars) &&
		`Only $${dollars.toFixed(2)} credit left, the limit is $${leastDollars}.`,
].filter(Boolean);

for (const text of problems) console.error(`::error::${text}`);
if (problems.length > 0) process.exit(1);
console.log("Cap Infra credit is healthy and uploads are allowed.");
