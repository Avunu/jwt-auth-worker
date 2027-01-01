import type { ProviderCredentials, Providers } from "./providers.ts";
import { DAY_SECONDS } from "./time.ts";
import { readCertificate } from "./certificate.ts";
import { z } from "zod";

const MAX_SESSION_DAYS = 365;
const MIN_SECRET_LENGTH = 32;

/** Variables and secrets of a deployment. */
interface SettingsVars {
	/** Encrypts signing keys at rest and signs cookies and sign-in pages. */
	readonly AUTH_SECRET: string;
	/** From address of every sign-in email. */
	readonly FROM_EMAIL: string;
	readonly FACEBOOK_CLIENT_ID?: string;
	readonly FACEBOOK_CLIENT_SECRET?: string;
	/** Both halves of a provider's credentials put its button on the sign-in page. */
	readonly GOOGLE_CLIENT_ID?: string;
	readonly GOOGLE_CLIENT_SECRET?: string;
	/** Public origin of this worker, which is also the OIDC issuer. */
	readonly ISSUER: string;
	readonly LINKEDIN_CLIENT_ID?: string;
	readonly LINKEDIN_CLIENT_SECRET?: string;
	/** Private key and certificate in PEM, used instead of a client secret. */
	readonly MICROSOFT_CERTIFICATE?: string;
	readonly MICROSOFT_CLIENT_ID?: string;
	readonly MICROSOFT_CLIENT_SECRET?: string;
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
	/** Providers people can sign in with, besides emailed codes. */
	readonly providers: Providers;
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

/**
 * Pairs up the two halves of a provider's credentials. One half alone leaves the provider out
 * instead of failing: they are set one after the other on a running worker, and everybody else
 * signs in meanwhile.
 *
 * @param clientId - The client id, if set.
 * @param clientSecret - The client secret, if set.
 * @returns The credentials, or nothing unless both are set.
 */
function credentials(
	clientId: string | undefined,
	clientSecret: string | undefined,
): ProviderCredentials | undefined {
	return clientId === undefined || clientSecret === undefined
		? undefined
		: { clientId, clientSecret };
}

/**
 * Pairs up a client id with the certificate that stands in for its secret.
 *
 * @param clientId - The client id, if set.
 * @param pem - Private key and certificate, if set.
 * @returns The credentials, or nothing unless both are set and complete.
 */
function certificateCredentials(
	clientId: string | undefined,
	pem: string | undefined,
): Providers["microsoft"] {
	const certificate = readCertificate(pem ?? "");
	return clientId === undefined || certificate === undefined
		? undefined
		: { certificate, clientId };
}

const credential = z.string().min(1).optional();

const settingsSchema = z
	.object({
		AUTH_SECRET: z.string().min(MIN_SECRET_LENGTH),
		FACEBOOK_CLIENT_ID: credential,
		FACEBOOK_CLIENT_SECRET: credential,
		FROM_EMAIL: z.email(),
		GOOGLE_CLIENT_ID: credential,
		GOOGLE_CLIENT_SECRET: credential,
		ISSUER: z
			.url({ protocol: /^https$/u })
			.refine((value) => new URL(value).pathname === "/", "must be an origin without a path"),
		LINKEDIN_CLIENT_ID: credential,
		LINKEDIN_CLIENT_SECRET: credential,
		MICROSOFT_CERTIFICATE: credential,
		MICROSOFT_CLIENT_ID: credential,
		MICROSOFT_CLIENT_SECRET: credential,
		SESSION_ABSOLUTE_DAYS: days.prefault("90"),
		SESSION_IDLE_DAYS: days.prefault("14"),
		TURNSTILE_SECRET_KEY: z.string().min(1),
		TURNSTILE_SITE_KEY: z.string().min(1),
	})
	.transform((vars): Settings => ({
		fromEmail: vars.FROM_EMAIL,
		issuer: new URL(vars.ISSUER).origin,
		providers: {
			facebook: credentials(vars.FACEBOOK_CLIENT_ID, vars.FACEBOOK_CLIENT_SECRET),
			google: credentials(vars.GOOGLE_CLIENT_ID, vars.GOOGLE_CLIENT_SECRET),
			linkedin: credentials(vars.LINKEDIN_CLIENT_ID, vars.LINKEDIN_CLIENT_SECRET),
			microsoft:
				certificateCredentials(vars.MICROSOFT_CLIENT_ID, vars.MICROSOFT_CERTIFICATE) ??
				credentials(vars.MICROSOFT_CLIENT_ID, vars.MICROSOFT_CLIENT_SECRET),
		},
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
