import { CONFIRM_ADDRESS, unsealIdentity } from "./identity.ts";
import { askForEmail } from "./sign-in-step.ts";
import { confirmScreen } from "./pages.ts";
import { expired } from "./messages.ts";
import type { Problem } from "./sign-in-step.ts";
import { PROVIDER_LABELS } from "./providers.ts";
import type { ProviderName } from "./providers.ts";
import { readSignedQuery } from "./signed-query.ts";
import type { Runtime } from "./runtime.ts";
import type { Screen } from "./pages.ts";
import { STATUS } from "./status.ts";

const ERROR_PARAMS = ["error", "error_description"];

/**
 * Explains why a provider did not sign somebody in. What the provider itself said stays out of the
 * page: whoever makes up a callback address can make that up too.
 *
 * @param provider - The provider.
 * @param code - Better Auth's or the provider's error code.
 * @returns The problem.
 */
function explain(provider: ProviderName, code: string): Problem {
	const label = PROVIDER_LABELS[provider];
	return {
		error:
			code === "email_not_found"
				? `${label} didn't share an email address. Please enter yours to get a code.`
				: `Signing in with ${label} didn't work. Try again, or get a code by email.`,
		status: STATUS.unauthorized,
	};
}

/**
 * Chooses the page for a sign-in that a provider could not complete by itself.
 *
 * @param provider - The provider.
 * @param runtime - The deployment.
 * @param params - The signed request, with the error added to it.
 * @returns The page.
 */
async function continueHere(
	provider: ProviderName,
	runtime: Runtime,
	params: URLSearchParams,
): Promise<Screen> {
	const [code, description] = ERROR_PARAMS.map((name) => params.get(name) ?? "");
	const query = new URLSearchParams(
		[...params].filter(([name]) => !ERROR_PARAMS.includes(name)),
	).toString();
	const signed = readSignedQuery(runtime, query);
	if (signed === undefined) {
		return expired();
	}
	// Anybody can put this error in a callback address, but only the gate can seal an identity.
	const sealed = code === CONFIRM_ADDRESS ? (description ?? "") : "";
	const identity = await unsealIdentity(runtime.settings, sealed);
	return identity === undefined
		? askForEmail(runtime, signed, explain(provider, code ?? ""))
		: confirmScreen({
				...signed,
				email: identity.email,
				identity: sealed,
				label: PROVIDER_LABELS[identity.provider],
				siteKey: runtime.settings.turnstileSiteKey,
			});
}

export { continueHere };
