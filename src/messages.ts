import { messageScreen } from "./pages.ts";
import type { Screen } from "./pages.ts";
import { STATUS } from "./status.ts";
import type { Tenant } from "./tenant.ts";

/**
 * The page has been open too long, or its request was tampered with.
 *
 * @param tenant - The site this is for.
 * @returns The page.
 */
function expired(tenant?: Tenant): Screen {
	return messageScreen({
		status: STATUS.gone,
		tenant,
		text: "This sign-in has expired. Please return to the site and try again.",
		title: "Sign-in expired",
	});
}

/**
 * The request is not one this provider accepts. It names no reason, so probing teaches nothing.
 *
 * @returns The page.
 */
function unrecognised(): Screen {
	return messageScreen({
		status: STATUS.badRequest,
		text: "This sign-in request is not valid for this provider. Please return to the site and try again.",
		title: "Unrecognised sign-in request",
	});
}

/**
 * The address has had too many wrong codes. It is not named: whoever sees this has not proven it.
 *
 * @param tenant - The site this is for.
 * @param minutes - How long the lockout lasts.
 * @returns The page.
 */
function locked(tenant: Tenant, minutes: number): Screen {
	return messageScreen({
		status: STATUS.tooManyRequests,
		tenant,
		text: `Too many incorrect codes have been entered for this address. Please wait about ${minutes} minute(s), then start again from ${tenant.displayName}.`,
		title: "Too many attempts",
	});
}

/**
 * The same code was submitted again after it worked.
 *
 * @param tenant - The site this is for.
 * @returns The page.
 */
function alreadySignedIn(tenant: Tenant): Screen {
	return messageScreen({
		tenant,
		text: `That code has already been used, and it worked. Return to ${tenant.displayName}, where you should be signed in.`,
		title: "You're already signed in",
	});
}

/**
 * An emailed link was opened in a browser that did not ask for it, or no longer works. Which of the
 * two is unknown, and neither is the site.
 *
 * @returns The page.
 */
function linkElsewhere(): Screen {
	return messageScreen({
		text: "This link only works for 5 minutes, in the browser you started signing in with. Go back there and enter the 6-digit code from the same email, or start again to get a new one.",
		title: "Enter your code instead",
	});
}

export { alreadySignedIn, expired, linkElsewhere, locked, unrecognised };
