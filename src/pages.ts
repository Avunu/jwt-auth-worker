import { CONTINUE_PATH, providerPath, SIGN_IN_PATH } from "./paths.ts";
import { DEFAULT_ACCENT, escapeHtml } from "./html.ts";
import { PARTIAL_HEADER, sha256Base64 } from "./http.ts";
import { PROVIDER_ICONS } from "./icons.ts";
import { PROVIDER_LABELS } from "./providers.ts";
import type { ProviderName } from "./providers.ts";
import { STATUS } from "./status.ts";
import type { Tenant } from "./tenant.ts";

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
const TURNSTILE_SCRIPT = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit&onload=authTurnstileReady`;

const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;padding:20px}
.card{background:#fff;border-radius:14px;box-shadow:0 2px 12px rgba(0,0,0,.08);padding:32px;width:100%;max-width:380px}
.logo{display:block;max-width:180px;max-height:48px;margin:0 auto 20px}
h1{font-size:19px;margin:0 0 4px}
.sub{margin:0 0 20px;font-size:14px;color:#666}
label{display:block;font-size:13px;font-weight:600;margin:0 0 6px}
input{width:100%;padding:11px 12px;font-size:16px;border:1px solid #d0d5dd;border-radius:8px;margin-bottom:16px}
input[inputmode=numeric]{letter-spacing:6px;text-align:center;font-family:ui-monospace,Menlo,monospace}
button{width:100%;padding:12px;font-size:15px;font-weight:600;color:#fff;background:var(--accent);border:0;border-radius:8px;cursor:pointer}
button:hover{filter:brightness(.92)}
button[disabled]{opacity:.6;cursor:default}
.other{display:block;margin:12px 0 0;text-align:center;color:var(--accent);font-weight:600;font-size:13px}
.or{display:flex;align-items:center;gap:12px;margin:20px 0 16px;font-size:13px;color:#666}
.or::before,.or::after{content:"";flex:1;border-top:1px solid #e4e7ec}
.provider{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 10px;background:#fff;color:#1a1a1a;border:1px solid #d0d5dd}
.provider svg{width:18px;height:18px}
.cf-turnstile{margin:0 0 16px;display:flex;justify-content:center}
.error{font-size:13px;border-radius:8px;padding:10px 12px;margin:0 0 16px;background:#fef2f2;color:#b91c1c}
`;

/** One screen: the card an enhanced form swaps in, and what a whole page needs around it. */
interface Screen {
	readonly body: string;
	/** Set-Cookie header to send along. */
	readonly cookie?: string | undefined;
	readonly status?: number | undefined;
	readonly tenant?: Tenant | undefined;
	readonly title: string;
}

/** What every step of a sign-in carries: the site it is for and Better Auth's signed request. */
interface SignInStep {
	readonly error?: string | undefined;
	/** Signed copy of the site's request. The page holds it, so no cookie has to. */
	readonly query: string;
	readonly status?: number | undefined;
	readonly tenant: Tenant;
}

function hidden(name: string, value: string): string {
	return `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
}

function errorBox(error: string | undefined): string {
	return error === undefined ? "" : `<p class="error" role="alert">${escapeHtml(error)}</p>`;
}

function otherAddress(query: string): string {
	return `<a class="other" href="${escapeHtml(`${SIGN_IN_PATH}?${query}`)}">Use a different email address</a>`;
}

function identityField(identity: string | undefined): string {
	return identity === undefined ? "" : hidden("identity", identity);
}

function turnstileWidget(siteKey: string): string {
	return `<div class="cf-turnstile" data-sitekey="${escapeHtml(siteKey)}"></div>`;
}

function providerButtons(providers: readonly ProviderName[], query: string): string {
	const buttons = providers.map(
		(name) => `<form method="post" action="${providerPath(name)}">${hidden("query", query)}
<button class="provider" type="submit"><svg viewBox="0 0 24 24" aria-hidden="true">${PROVIDER_ICONS[name]}</svg>Continue with ${PROVIDER_LABELS[name]}</button>
</form>`,
	);
	return buttons.length === 0 ? "" : `<p class="or">or</p>${buttons.join("")}`;
}

/**
 * Asks for an email address.
 *
 * @param step - What the page is for and carries.
 * @returns The page.
 */
function emailScreen(
	step: SignInStep & { readonly providers: readonly ProviderName[]; readonly siteKey: string },
): Screen {
	const { error, providers, query, siteKey, status, tenant } = step;
	return {
		body: `<h1>Sign in</h1>
<p class="sub">to ${escapeHtml(tenant.displayName)}</p>
${errorBox(error)}
<form method="post" action="${SIGN_IN_PATH}">
${hidden("step", "request")}${hidden("query", query)}
<label for="email">Email address</label>
<input id="email" name="email" type="email" required autofocus placeholder="you@example.com" autocomplete="email">
${turnstileWidget(siteKey)}
<button type="submit">Email me a code</button>
</form>
${providerButtons(providers, query)}`,
		status,
		tenant,
		title: "Sign in",
	};
}

/**
 * Asks to confirm the address of an account at a provider with an emailed code.
 *
 * @param step - What the page is for and carries.
 * @returns The page.
 */
function confirmScreen(
	step: SignInStep & {
		readonly email: string;
		readonly identity: string;
		readonly label: string;
		readonly siteKey: string;
	},
): Screen {
	const { email, identity, label, query, siteKey, tenant } = step;
	return {
		body: `<h1>Confirm your email address</h1>
<p class="sub">${escapeHtml(label)} says you use ${escapeHtml(email)}. We'll email you a code to make sure it's still yours. After that, ${escapeHtml(label)} is enough to sign in, and we'll only check again once in a while.</p>
<form method="post" action="${SIGN_IN_PATH}">
${hidden("step", "request")}${hidden("query", query)}${hidden("email", email)}${identityField(identity)}
${turnstileWidget(siteKey)}
<button type="submit">Email me a code</button>
</form>
${otherAddress(query)}`,
		tenant,
		title: "Confirm your email address",
	};
}

/**
 * Asks for the emailed code.
 *
 * @param step - What the page is for and carries.
 * @returns The page.
 */
function pinScreen(
	step: SignInStep & {
		readonly challenge: string;
		readonly cookie?: string;
		readonly email: string;
		/** Sealed account at a provider that the code confirms the address of. */
		readonly identity?: string | undefined;
	},
): Screen {
	const { challenge, cookie, email, error, identity, query, status, tenant } = step;
	return {
		body: `<h1>Enter your code</h1>
<p class="sub">We emailed a 6-digit code to ${escapeHtml(email)}. Enter it here, or open the link from that email in this browser.</p>
${errorBox(error)}
<form method="post" action="${SIGN_IN_PATH}" autocomplete="off">
${hidden("step", "verify")}${hidden("query", query)}${hidden("email", email)}${hidden("challenge", challenge)}${identityField(identity)}
<label for="pin">6-digit code</label>
<input id="pin" name="pin" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autofocus autocomplete="one-time-code" placeholder="000000">
<button type="submit">Sign in</button>
</form>
${otherAddress(query)}`,
		cookie,
		status,
		tenant,
		title: "Enter your code",
	};
}

/**
 * Asks before using an existing session at a site for the first time, so that being signed in at
 * one site never quietly creates an account at another.
 *
 * @param step - What the page is for and carries.
 * @returns The page.
 */
function continueScreen(step: SignInStep & { readonly email: string }): Screen {
	const { email, query, tenant } = step;
	return {
		body: `<h1>Sign in to ${escapeHtml(tenant.displayName)}</h1>
<p class="sub">You're signed in as ${escapeHtml(email)}</p>
<form method="post" action="${CONTINUE_PATH}">
${hidden("query", query)}${hidden("email", email)}
<button type="submit">Continue</button>
</form>
${otherAddress(query)}`,
		tenant,
		title: "Continue",
	};
}

/**
 * Tells somebody something, with nothing to fill in.
 *
 * @param message - What to tell them.
 * @returns The page.
 */
function messageScreen(message: {
	readonly status?: number | undefined;
	readonly tenant?: Tenant | undefined;
	readonly text: string;
	readonly title: string;
}): Screen {
	const { status, tenant, text, title } = message;
	return {
		body: `<h1>${escapeHtml(title)}</h1><p class="sub">${escapeHtml(text)}</p>`,
		status,
		tenant,
		title,
	};
}

function renderCard({ body, tenant }: Screen): string {
	const logo =
		tenant?.logoUrl === undefined
			? ""
			: `<img class="logo" src="${escapeHtml(tenant.logoUrl)}" alt="${escapeHtml(tenant.displayName)}">`;
	return `<main class="card" id="card">${logo}${body}</main>`;
}

function renderPage(screen: Screen): string {
	const accent = screen.tenant?.accentColor ?? DEFAULT_ACCENT;
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${escapeHtml(screen.title)}</title>
<style>:root{--accent:${escapeHtml(accent)}}${STYLE}</style>
</head>
<body>${renderCard(screen)}
<script>${CLIENT_SCRIPT}</script>
<script src="${escapeHtml(TURNSTILE_SCRIPT)}" async defer></script>
</body>
</html>`;
}

/**
 * Only the one inline script and Turnstile may run, and nobody may frame these pages.
 *
 * There is no `form-action` on purpose. Chrome also applies it to the redirect that follows a form
 * submission, which is exactly how a sign-in returns to the site.
 *
 * @returns The header.
 */
async function contentSecurityPolicy(): Promise<string> {
	return [
		"default-src 'none'",
		`script-src 'sha256-${await sha256Base64(CLIENT_SCRIPT)}' ${TURNSTILE_ORIGIN}`,
		`frame-src ${TURNSTILE_ORIGIN}`,
		`connect-src 'self' ${TURNSTILE_ORIGIN}`,
		"style-src 'unsafe-inline'",
		"img-src 'self' https:",
		"base-uri 'none'",
		"frame-ancestors 'none'",
	].join("; ");
}

/**
 * Answers with a screen: the card alone for an enhanced form, a whole page otherwise.
 *
 * @param request - The visitor's request.
 * @param screen - The screen to show.
 * @returns The response.
 */
async function respond(request: Request, screen: Screen): Promise<Response> {
	const partial = request.headers.has(PARTIAL_HEADER);
	const response = new Response(partial ? renderCard(screen) : renderPage(screen), {
		headers: {
			// Not `no-store`, which would also drop the page from the back/forward cache while its owner
			// Is away reading their email.
			"Cache-Control": "private, no-cache",
			"Content-Security-Policy": await contentSecurityPolicy(),
			"Content-Type": "text/html; charset=utf-8",
			"Referrer-Policy": "same-origin",
			"X-Content-Type-Options": "nosniff",
			"X-Frame-Options": "DENY",
		},
		status: screen.status ?? STATUS.ok,
	});
	if (screen.cookie !== undefined) {
		response.headers.set("Set-Cookie", screen.cookie);
	}
	return response;
}

export type { Screen, SignInStep };

export { confirmScreen, continueScreen, emailScreen, messageScreen, pinScreen, respond };
