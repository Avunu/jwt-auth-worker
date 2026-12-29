import { DAY_SECONDS } from "./time.ts";
import { z } from "zod";

const MAX_SESSION_DAYS = 365;
const MIN_SECRET_LENGTH = 32;

/** Variables and secrets of a deployment. */
interface SettingsVars {
	/** Encrypts signing keys at rest and signs cookies and sign-in pages. */
	readonly AUTH_SECRET: string;
	/** From address of every sign-in email. */
	readonly FROM_EMAIL: string;
	/** Public origin of this worker, which is also the OIDC issuer. */
	readonly ISSUER: string;
	/** Longest a session may last however active it is, in days. Defaults to 90. */
	readonly SESSION_ABSOLUTE_DAYS?: string;
	/** Days without a visit after which a session ends. Defaults to 14. */
	readonly SESSION_IDLE_DAYS?: string;
	/** Turnstile secret key. */
	readonly TURNSTILE_SECRET_KEY: string;
	/** Turnstile site key. */
	readonly TURNSTILE_SITE_KEY: string;
}

/** Settings shared by every tenant, checked once per isolate. */
interface Settings {
	readonly fromEmail: string;
	/** Origin of this provider, without a trailing slash. */
	readonly issuer: string;
	readonly secret: string;
	readonly sessionAbsoluteSeconds: number;
	readonly sessionIdleSeconds: number;
	readonly turnstileSecretKey: string;
	readonly turnstileSiteKey: string;
}

const days = z.coerce
	.number()
	.positive()
	.max(MAX_SESSION_DAYS)
	.transform((value) => Math.round(value * DAY_SECONDS));

const settingsSchema = z
	.object({
		AUTH_SECRET: z.string().min(MIN_SECRET_LENGTH),
		FROM_EMAIL: z.email(),
		ISSUER: z
			.url({ protocol: /^https$/u })
			.refine((value) => new URL(value).pathname === "/", "must be an origin without a path"),
		SESSION_ABSOLUTE_DAYS: days.prefault("90"),
		SESSION_IDLE_DAYS: days.prefault("14"),
		TURNSTILE_SECRET_KEY: z.string().min(1),
		TURNSTILE_SITE_KEY: z.string().min(1),
	})
	.transform((vars): Settings => ({
		fromEmail: vars.FROM_EMAIL,
		issuer: new URL(vars.ISSUER).origin,
		secret: vars.AUTH_SECRET,
		sessionAbsoluteSeconds: vars.SESSION_ABSOLUTE_DAYS,
		sessionIdleSeconds: vars.SESSION_IDLE_DAYS,
		turnstileSecretKey: vars.TURNSTILE_SECRET_KEY,
		turnstileSiteKey: vars.TURNSTILE_SITE_KEY,
	}));

/**
 * Reads the settings out of the worker's environment.
 *
 * @param vars - The variables and secrets.
 * @returns The settings.
 * @throws {z.ZodError} When a setting is missing or malformed.
 */
function parseSettings(vars: SettingsVars): Settings {
	return settingsSchema.parse(vars);
}

export type { Settings, SettingsVars };

export { parseSettings };
