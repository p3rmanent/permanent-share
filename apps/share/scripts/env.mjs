import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
	if (existsSync(file)) process.loadEnvFile(file);
}

if (!process.env.DATABASE_URL) {
	console.error("DATABASE_URL is not set");
	process.exit(1);
}
