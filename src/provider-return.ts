import { callbackPath, ERROR_PATH, SIGN_IN_PATH } from "./paths.ts";
import { endPreviousSession, returnToSite } from "./return-to-site.ts";
import { expired, unrecognised } from "./messages.ts";
import { callEngine } from "./runtime.ts";
import { continueHere } from "./provider-problem.ts";
import { engineTarget } from "./follow.ts";
import { isScripted } from "./http.ts";
import type { ProviderName } from "./providers.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import type { Screen } from "./pages.ts";
import { STATUS } from "./status.ts";

/**
 * Finds the page for a sign-in that did not work out at the provider.
 *
 * @param provider - The provider.
 * @param runtime - The deployment.
 * @param target - Where Better Auth wants to go next.
 * @returns The page, or nothing when the sign-in did work out.
 */
async function findScreen(
	provider: ProviderName,
	runtime: Runtime,
	target: string | undefined,
): Promise<Screen | undefined> {
	if (target === undefined) {
		return unrecognised();
	}
	const { origin, pathname, searchParams } = new URL(target);
	if (origin !== runtime.settings.issuer) {
		return undefined;
	}
	if (pathname === ERROR_PATH) {
		return expired();
	}
	return pathname === SIGN_IN_PATH ? continueHere(provider, runtime, searchParams) : undefined;
}

/**
 * Receives somebody back from a provider.
 *
 * @param provider - The provider whose callback this is.
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the site, or the page to continue on.
 */
async function returnFromProvider(
	provider: ProviderName,
	request: Request,
	runtime: Runtime,
): Promise<Response> {
	if (isScripted(request)) {
		return new Response(undefined, { status: STATUS.noContent });
	}
	const signedIn = await callEngine(runtime, request, {
		path: `${callbackPath(provider)}${new URL(request.url).search}`,
	});
	const target = await engineTarget(signedIn, runtime.settings.issuer);
	const screen = await findScreen(provider, runtime, target);
	if (target === undefined || screen !== undefined) {
		return respond(request, screen ?? unrecognised());
	}
	await endPreviousSession(request, runtime);
	return returnToSite({ request, runtime, signedIn, target });
}

export { returnFromProvider };
