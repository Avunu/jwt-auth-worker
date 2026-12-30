import path from "node:path";

const ROOT = path.join(import.meta.dir, "..");

async function bundle(config: Bun.BuildConfig): Promise<string> {
	const { outputs } = await Bun.build(config);
	const [output] = outputs;
	if (output === undefined) {
		throw new Error("The bundler produced no output.");
	}
	return output.text();
}

/**
 * Bundles the browser script into one line that can sit inside a page.
 *
 * @returns The script.
 */
async function bundleClient(): Promise<string> {
	const script = await bundle({
		entrypoints: [path.join(ROOT, "browser/main.ts")],
		format: "iife",
		minify: true,
		target: "browser",
	});
	return script.trim();
}

/** What {@link bundleWorker} builds. */
interface WorkerBundle {
	readonly entrypoint: string;
	/** Leaves npm dependencies as imports, for the published package. */
	readonly externalPackages: boolean;
}

/**
 * Bundles a worker entry point with the browser script inserted.
 *
 * @param options - What to build.
 * @returns The JavaScript module.
 */
async function bundleWorker(options: WorkerBundle): Promise<string> {
	return bundle({
		conditions: ["workerd", "worker"],
		define: { CLIENT_SCRIPT: JSON.stringify(await bundleClient()) },
		entrypoints: [options.entrypoint],
		external: ["cloudflare:*", "node:*"],
		format: "esm",
		packages: options.externalPackages ? "external" : "bundle",
		target: "browser",
	});
}

export type { WorkerBundle };

export { bundleClient, bundleWorker };
