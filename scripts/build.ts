import { $ } from "bun";
import { bundleWorker } from "./bundle.ts";
import path from "node:path";

const ROOT = path.join(import.meta.dir, "..");

await $`rm -rf dist`.cwd(ROOT);
await Bun.write(
	path.join(ROOT, "dist/index.js"),
	await bundleWorker({ entrypoint: path.join(ROOT, "src/index.ts"), externalPackages: true }),
);
await $`bunx tsc -p src/tsconfig.build.json`.cwd(ROOT);
