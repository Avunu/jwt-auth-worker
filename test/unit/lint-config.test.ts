import { expect, test } from "bun:test";
import deslop from "ai-deslop";

const NOT_ENABLED = [
	// Needs a Tailwind stylesheet, and there is none here.
	"canonical-class-names",
	// A second name for no-poor-substring-tests.
	"no-constant-substring-tests",
];

test("every rule ai-deslop exports is enabled", async () => {
	const config = await Bun.file(".oxlintrc.json").text();
	const missing = Object.keys(deslop.rules).filter((rule) => !config.includes(`"deslop/${rule}":`));

	expect(missing.toSorted()).toEqual(NOT_ENABLED);
});
