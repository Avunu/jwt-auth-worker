import type { LoginGuard } from "./login-guard.ts";
import type { SettingsVars } from "./settings.ts";

/** Everything a deployment provides. Every binding is required. */
interface AuthWorkerEnv extends SettingsVars {
	/** Users, sessions, consents, codes and signing keys. */
	readonly DB: D1Database;
	/** Native Email Sending binding. */
	readonly EMAIL: SendEmail;
	/** One instance per email address, capping PIN guesses. */
	readonly LOGIN_GUARD: DurableObjectNamespace<LoginGuard>;
	/** Per-address throttle on sending codes. */
	readonly RL_EMAIL: RateLimit;
	/** Per-IP throttle on submitting forms. */
	readonly RL_IP: RateLimit;
}

export type { AuthWorkerEnv };
