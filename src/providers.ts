import type { BetterAuthOptions } from "better-auth";
import { certificateAssertion } from "./certificate.ts";
import type { ClientCertificate } from "./certificate.ts";
import { emailSchema } from "./address.ts";
import type { MicrosoftOptions } from "better-auth/social-providers";
import { z } from "zod";

/** Every outside provider people can sign in with, in the order of the buttons. */
const PROVIDER_NAMES = ["google", "microsoft", "facebook", "linkedin"] as const;

type ProviderName = (typeof PROVIDER_NAMES)[number];

/** How people know the providers. */
const PROVIDER_LABELS: Readonly<Record<ProviderName, string>> = {
	facebook: "Facebook",
	google: "Google",
	linkedin: "LinkedIn",
	microsoft: "Microsoft",
};

/** What a provider issued to this deployment. */
interface ProviderCredentials {
	readonly clientId: string;
	readonly clientSecret: string;
}

/** What Microsoft issued, which can be a certificate instead of a secret. */
interface CertificateCredentials {
	readonly certificate: ClientCertificate;
	readonly clientId: string;
}

/** The providers a deployment has credentials for. */
interface Providers {
	readonly facebook?: ProviderCredentials | undefined;
	readonly google?: ProviderCredentials | undefined;
	readonly linkedin?: ProviderCredentials | undefined;
	readonly microsoft?: CertificateCredentials | ProviderCredentials | undefined;
}

/** What a provider says about somebody. */
interface ProviderClaim {
	/** The provider's own permanent id of the account. */
	readonly accountId: string;
	readonly email: string;
	/** Whether the provider itself runs the mailbox or its domain, so that its word is enough. */
	readonly vouched: boolean;
}

/** Microsoft's fixed tenant id of personal accounts. */
const MICROSOFT_PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

/** Domains on which only Microsoft hands out addresses. */
const MICROSOFT_DOMAINS: ReadonlySet<string> = new Set([
	"hotmail.com",
	"live.com",
	"msn.com",
	"outlook.com",
]);

/**
 * Reads the claims of each provider.
 *
 * Sites give access to whoever holds an address, administrators included. "Verified" is therefore
 * not enough: it can mean verified years ago, or by the administrator of some other organisation. A
 * provider is only believed about mailboxes that it runs itself.
 */
const CLAIM_SCHEMAS: Readonly<Record<ProviderName, z.ZodType<ProviderClaim>>> = {
	// Says nothing about when or whether it checked the address.
	facebook: z
		.object({ email: emailSchema, id: z.string().min(1) })
		.transform(({ email, id }) => ({ accountId: id, email, vouched: false })),
	// Google's own rule: authoritative for Gmail, and for Workspace, which is what `hd` stands for.
	// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
	google: z
		.object({
			email: emailSchema,
			email_verified: z.boolean().default(false),
			hd: z.string().min(1).optional(),
			sub: z.string().min(1),
		})
		.transform(({ email, email_verified: verified, hd, sub }) => ({
			accountId: sub,
			email,
			vouched: verified && (hd !== undefined || email.endsWith("@gmail.com")),
		})),
	// Checks an address when it is added, which may be long ago.
	linkedin: z
		.object({ email: emailSchema, sub: z.string().min(1) })
		.transform(({ email, sub }) => ({ accountId: sub, email, vouched: false })),
	// The administrator of any organisation can give its accounts any address, this one included.
	// https://learn.microsoft.com/entra/identity-platform/claims-validation
	microsoft: z
		.object({ email: emailSchema, oid: z.string().min(1), tid: z.string() })
		.transform(({ email, oid, tid }) => ({
			accountId: oid,
			email,
			vouched:
				tid === MICROSOFT_PERSONAL_TENANT &&
				MICROSOFT_DOMAINS.has(email.slice(email.lastIndexOf("@") + 1)),
		})),
};

/** A provider's profile, which is only ever read through a schema. */
type Profile = Parameters<z.ZodType["safeParse"]>[0];

/**
 * Reads what a provider says about somebody.
 *
 * @param provider - The provider.
 * @param profile - Its raw profile or ID token claims.
 * @returns The claim, or nothing when the profile lacks an id or an address.
 */
function readClaim(provider: ProviderName, profile: Profile): ProviderClaim | undefined {
	return CLAIM_SCHEMAS[provider].safeParse(profile).data;
}

/** What to change about a profile: whether its address counts as proven. */
type MappedProfile = Readonly<Record<"emailVerified", boolean>>;

/** Turns a profile into the fields Better Auth stores. */
interface ProfileMapper {
	readonly mapProfileToUser: (profile: Profile) => MappedProfile;
}

function mapper(provider: ProviderName): ProfileMapper {
	return {
		mapProfileToUser: (profile) => ({
			emailVerified: readClaim(provider, profile)?.vouched === true,
		}),
	};
}

/** Providers to send people to, asking them which account to use. */
const CHOOSE_ACCOUNT = { prompt: "select_account" } as const;

type MicrosoftClient = Pick<MicrosoftOptions, "clientAssertion" | "clientId" | "clientSecret">;

function microsoftClient(
	credentials: CertificateCredentials | ProviderCredentials,
): MicrosoftClient {
	return "certificate" in credentials
		? {
				clientAssertion: certificateAssertion(credentials.certificate),
				clientId: credentials.clientId,
			}
		: credentials;
}

/**
 * Configures the providers a deployment has credentials for.
 *
 * @param providers - The credentials.
 * @returns Better Auth's provider options.
 */
function socialProviders(providers: Providers): NonNullable<BetterAuthOptions["socialProviders"]> {
	const { facebook, google, linkedin, microsoft } = providers;
	return {
		...(facebook && { facebook: { ...facebook, ...mapper("facebook") } }),
		...(google && { google: { ...google, ...mapper("google"), ...CHOOSE_ACCOUNT } }),
		...(linkedin && { linkedin: { ...linkedin, ...mapper("linkedin") } }),
		...(microsoft && {
			microsoft: {
				...microsoftClient(microsoft),
				...mapper("microsoft"),
				...CHOOSE_ACCOUNT,
				// The default scopes also ask for access to the account while its owner is away.
				disableDefaultScope: true,
				disableProfilePhoto: true,
				scope: ["openid", "profile", "email"],
			},
		}),
	};
}

export type { ProviderClaim, ProviderCredentials, ProviderName, Providers };

export { PROVIDER_LABELS, PROVIDER_NAMES, readClaim, socialProviders };
