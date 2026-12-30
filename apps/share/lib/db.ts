import "server-only";
import { type NeonQueryFunction, neon } from "@neondatabase/serverless";

let client: NeonQueryFunction<false, false> | undefined;

function connection() {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error("DATABASE_URL is not set");
	client ??= neon(url);
	return client;
}

export async function sql<Row = Record<string, unknown>>(
	strings: TemplateStringsArray,
	...values: unknown[]
): Promise<Row[]> {
	return (await connection()(strings, ...values)) as Row[];
}
