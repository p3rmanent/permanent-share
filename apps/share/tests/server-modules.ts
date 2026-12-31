import { registerHooks } from "node:module";

// Lets node load the site's server files outside Next: resolves "@/" and
// replaces what only exists inside a request.
const root = new URL("../", import.meta.url).href;
const empty = "data:text/javascript,";
const stand: Record<string, string> = {
	"server-only": empty,
	"next/cache": `${empty}export const revalidatePath = (path) => globalThis.refreshed.push(path)`,
	"next/headers": `${empty}export const cookies = async () => new Map()`,
	"next/server": `${empty}export const after = (work) => globalThis.afterWork.push(work)`,
	"@/lib/on-ready": `${empty}export const onAssetReady = async (asset) => globalThis.readyAssets.push(asset.id)`,
};

registerHooks({
	resolve(specifier, context, next) {
		const url = stand[specifier];
		if (url) return { url, shortCircuit: true };
		if (specifier.startsWith("@/")) {
			return next(`${root}${specifier.slice(2)}.ts`, context);
		}
		return next(specifier, context);
	},
});
