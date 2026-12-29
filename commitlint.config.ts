import { RuleConfigSeverity } from "@commitlint/types";
import type { UserConfig } from "@commitlint/types";

/** Release Please reads the commit messages, so a malformed one would be missing from a release. */
const config: UserConfig = {
	extends: ["@commitlint/config-conventional"],
	rules: {
		"subject-case": [RuleConfigSeverity.Error, "never", ["upper-case"]],
		"subject-empty": [RuleConfigSeverity.Error, "never"],
		"type-empty": [RuleConfigSeverity.Error, "never"],
		"type-enum": [
			RuleConfigSeverity.Error,
			"always",
			[
				"build",
				"chore",
				"ci",
				"docs",
				"feat",
				"fix",
				"perf",
				"refactor",
				"revert",
				"style",
				"test",
			],
		],
	},
};

export default config;
