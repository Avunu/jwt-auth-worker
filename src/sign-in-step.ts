import { isOwnForm, readForm, sha256Hex } from "./http.ts";
import { emailScreen } from "./pages.ts";
import type { FormFields } from "./http.ts";
import type { LoginGuard } from "./login-guard.ts";
import { PROVIDER_NAMES } from "./providers.ts";
import { readSignedQuery } from "./signed-query.ts";
import type { Runtime } from "./runtime.ts";
import type { Screen } from "./pages.ts";
import type { SignedQuery } from "./signed-query.ts";

/** One submitted form, and what it belongs to. */
interface Submission {
	readonly fields: FormFields;
	readonly request: Request;
	readonly runtime: Runtime;
	readonly signed: SignedQuery;
}

/** A problem to show above the form. */
interface Problem {
	readonly error: string;
	readonly status: number;
}

/**
 * Reads a form, provided it came from this provider's own page and its sign-in is still open.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns The submission, or nothing when it has to start again.
 */
async function readSubmission(request: Request, runtime: Runtime): Promise<Submission | undefined> {
	const fields = isOwnForm(request, runtime.settings.issuer) ? await readForm(request) : undefined;
	const signed = readSignedQuery(runtime, fields?.["query"] ?? "");
	return fields === undefined || signed === undefined
		? undefined
		: { fields, request, runtime, signed };
}

/**
 * Finds the guard of an address. It is named by a hash, so no address shows up in logs or
 * dashboards.
 *
 * @param runtime - The deployment.
 * @param address - The email address.
 * @returns The guard.
 */
async function guardFor(runtime: Runtime, address: string): Promise<DurableObjectStub<LoginGuard>> {
	return runtime.env.LOGIN_GUARD.getByName(await sha256Hex(address));
}

/**
 * Builds the page that asks for an address.
 *
 * @param runtime - The deployment.
 * @param signed - The sign-in it belongs to.
 * @param problem - What went wrong before, if anything.
 * @returns The page.
 */
function askForEmail(runtime: Runtime, signed: SignedQuery, problem?: Problem): Screen {
	const { providers, turnstileSiteKey: siteKey } = runtime.settings;
	const offered = PROVIDER_NAMES.filter((name) => providers[name] !== undefined);
	return emailScreen({ ...signed, ...problem, providers: offered, siteKey });
}

export type { Problem, Submission };

export { askForEmail, guardFor, readSubmission };
