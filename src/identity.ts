import type { BetterAuthOptions, GenericEndpointContext } from "better-auth";
import { PROVIDER_NAMES, readClaim } from "./providers.ts";
import type { ProviderClaim, ProviderName } from "./providers.ts";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { emailSchema } from "./address.ts";
import { MS_PER_SECOND } from "./time.ts";
import type { Settings } from "./settings.ts";
import { z } from "zod";

const SEAL_SECONDS = 600;

/** Error code for an account whose address still has to be confirmed with an emailed code. */
const CONFIRM_ADDRESS = "confirm_address";

const providerSchema: z.ZodType<ProviderName> = z.enum(PROVIDER_NAMES);

/** An account at a provider that waits for its address to be confirmed. */
interface PendingIdentity {
	/** The provider's own permanent id of the account. */
	readonly accountId: string;
	readonly email: string;
	readonly expiresAt: number;
	readonly provider: ProviderName;
}

const identitySchema: z.ZodType<PendingIdentity> = z.object({
	accountId: z.string().min(1),
	email: emailSchema,
	expiresAt: z.number(),
	provider: providerSchema,
});

/** When the address of an account was last confirmed with a code, and which address that was. */
interface Confirmation {
	readonly at: number;
	readonly email: string;
}

type Gate = NonNullable<NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]>;

type GateResult = Awaited<ReturnType<Gate>>;

type InternalAdapter = GenericEndpointContext["context"]["internalAdapter"];

function sealingKey(settings: Settings): string {
	return `${settings.secret}.identity`;
}

/**
 * Encrypts a pending identity. It passes through the browser, where nobody may make one up.
 *
 * @param settings - The deployment's settings.
 * @param identity - The account.
 * @returns The sealed identity.
 */
async function sealIdentity(settings: Settings, identity: PendingIdentity): Promise<string> {
	return symmetricEncrypt({ data: JSON.stringify(identity), key: sealingKey(settings) });
}

/**
 * Reads a sealed identity.
 *
 * @param settings - The deployment's settings.
 * @param sealed - The sealed identity, as the browser sent it.
 * @returns The account, or nothing when it is forged or too old.
 */
async function unsealIdentity(
	settings: Settings,
	sealed: string,
): Promise<PendingIdentity | undefined> {
	try {
		const data = await symmetricDecrypt({ data: sealed, key: sealingKey(settings) });
		const identity = identitySchema.parse(JSON.parse(data));
		return identity.expiresAt > Date.now() ? identity : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Tells whether a provider's account may sign in without a code.
 *
 * A confirmed account counts for as long as a session could last. Somebody who loses a mailbox
 * therefore loses the sites with it, just as they would with codes alone.
 *
 * @param settings - The deployment's settings.
 * @param claim - What the provider says.
 * @param confirmation - When the account was linked, if it was.
 * @returns Whether to let it in.
 */
function isProven(
	settings: Settings,
	claim: ProviderClaim,
	confirmation: Confirmation | undefined,
): boolean {
	if (confirmation === undefined) {
		return claim.vouched;
	}
	const until = confirmation.at + settings.sessionAbsoluteSeconds * MS_PER_SECOND;
	return confirmation.email === claim.email && (claim.vouched || until > Date.now());
}

async function findConfirmation(
	adapter: InternalAdapter,
	accountId: string,
	providerId: ProviderName,
): Promise<Confirmation | undefined> {
	const owner = await adapter.findAccountOwnerByKey({ accountId, providerId });
	return owner?.kind === "owned"
		? { at: owner.account.updatedAt.getTime(), email: owner.user.email }
		: undefined;
}

async function demandCode(
	settings: Settings,
	claim: ProviderClaim,
	provider: ProviderName,
): Promise<GateResult> {
	const { accountId, email } = claim;
	const expiresAt = Date.now() + SEAL_SECONDS * MS_PER_SECOND;
	return {
		error: CONFIRM_ADDRESS,
		errorDescription: await sealIdentity(settings, { accountId, email, expiresAt, provider }),
	};
}

/**
 * Decides whether an account at a provider may sign in. Better Auth asks before it creates a
 * person, links an account to one, or signs in with a linked account, and refuses when this fails.
 *
 * @param settings - The deployment's settings.
 * @returns The gate. It refuses with a sealed identity when a code would settle the matter.
 */
function identityGate(settings: Settings): Gate {
	return async ({ source: { method, oauth } }, { context }): Promise<GateResult> => {
		const allowed = undefined;
		if (method !== "oauth") {
			return allowed;
		}
		const provider = providerSchema.safeParse(oauth?.providerId).data;
		const claim = provider && readClaim(provider, oauth?.profile);
		if (provider === undefined || claim === undefined) {
			return { error: "unusable_profile" };
		}
		const { internalAdapter } = context;
		const confirmation = await findConfirmation(internalAdapter, claim.accountId, provider);
		return isProven(settings, claim, confirmation)
			? allowed
			: demandCode(settings, claim, provider);
	};
}

/**
 * Remembers that the owner of an address confirmed an account at a provider. An account that was
 * confirmed for another address before moves to this one.
 *
 * @param adapter - Better Auth's access to the database.
 * @param identity - The account.
 */
async function linkIdentity(adapter: InternalAdapter, identity: PendingIdentity): Promise<void> {
	const { accountId, email, provider: providerId } = identity;
	const [found, owner] = await Promise.all([
		adapter.findUserByEmail(email),
		adapter.findAccountOwnerByKey({ accountId, providerId }),
	]);
	if (found === null) {
		throw new Error("Nobody has the address that was just confirmed.");
	}
	const userId = found.user.id;
	await (owner === null
		? adapter.linkAccount({ accountId, providerId, userId })
		: adapter.updateAccount(owner.account.id, { updatedAt: new Date(), userId }));
}

export type { PendingIdentity };

export { CONFIRM_ADDRESS, identityGate, linkIdentity, sealIdentity, unsealIdentity };
