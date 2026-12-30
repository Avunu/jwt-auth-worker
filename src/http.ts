import { STATUS } from "./status.ts";
import { z } from "zod";

/** Request header that asks for a card instead of a whole page. */
const PARTIAL_HEADER = "X-Partial";

/** Response header that names the next address, because `fetch` would follow a 302 by itself. */
const REDIRECT_HEADER = "X-Auth-Redirect";

/**
 * Reads the Cookie header. HTTP/2 browsers may send several, which `Headers` joins with a comma. No
 * cookie value can contain one, so they are put back together with semicolons.
 *
 * @param request - The visitor's request.
 * @returns The Cookie header, empty when there is none.
 */
function readCookies(request: Request): string {
	return (request.headers.get("Cookie") ?? "").replaceAll(",", ";");
}

/**
 * Reads one cookie.
 *
 * @param request - The visitor's request.
 * @param name - The cookie's name.
 * @returns Its value, or nothing.
 */
function readCookie(request: Request, name: string): string | undefined {
	return readCookies(request)
		.split(";")
		.map((pair) => pair.trim())
		.find((pair) => pair.startsWith(`${name}=`))
		?.slice(name.length + 1);
}

/**
 * Puts the cookies a response sets on top of the ones the browser sent.
 *
 * @param sent - Cookie header the browser sent.
 * @param response - Response whose cookies win.
 * @returns The resulting Cookie header.
 */
function mergeCookies(sent: string, response: Response): string {
	const jar = new Map<string, string>();
	const pairs = [
		...sent.split(";"),
		...response.headers.getSetCookie().map((cookie) => cookie.replace(/;.*$/u, "")),
	];
	for (const pair of pairs) {
		const [name = "", ...value] = pair.trim().split("=");
		if (name !== "") {
			jar.set(name, value.join("="));
		}
	}
	return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/**
 * Sends the browser elsewhere, handing over any cookies set on the way. An enhanced form gets the
 * address in a header and navigates by itself.
 *
 * @param request - The visitor's request.
 * @param location - Where to go.
 * @param cookies - Set-Cookie headers to hand over.
 * @returns The redirect.
 */
function redirect(request: Request, location: string, cookies: readonly string[] = []): Response {
	const response = request.headers.has(PARTIAL_HEADER)
		? new Response(undefined, { headers: { [REDIRECT_HEADER]: location } })
		: new Response(undefined, { headers: { Location: location }, status: STATUS.found });
	response.headers.set("Cache-Control", "no-store");
	for (const cookie of cookies) {
		response.headers.append("Set-Cookie", cookie);
	}
	return response;
}

/**
 * Tells whether a form was submitted from one of this provider's own pages. Session cookies are
 * `SameSite=Lax`, but a sign-in needs none, so without this another site could sign a visitor in as
 * somebody else.
 *
 * @param request - The visitor's request.
 * @param issuer - Origin of this provider.
 * @returns Whether to trust the form.
 */
function isOwnForm(request: Request, issuer: string): boolean {
	const site = request.headers.get("Sec-Fetch-Site") ?? "";
	return site === "" ? request.headers.get("Origin") === issuer : site === "same-origin";
}

/**
 * Tells whether a script or a preloading browser, rather than a person following a link, asked for
 * a page. Browsers that send no fetch metadata count as people.
 *
 * @param request - The visitor's request.
 * @returns Whether to ignore the request.
 */
function isScripted(request: Request): boolean {
	return (
		(request.headers.get("Sec-Fetch-Mode") ?? "navigate") !== "navigate" ||
		request.headers.has("Sec-Purpose")
	);
}

/** Text fields of a submitted form. */
type FormFields = Readonly<Partial<Record<string, string>>>;

const formSchema: z.ZodType<FormFields> = z.record(z.string(), z.string());

/**
 * Reads a submitted form, or nothing when the body is not one.
 *
 * @param request - The visitor's request.
 * @returns The fields, or nothing.
 */
async function readForm(request: Request): Promise<FormFields | undefined> {
	try {
		return formSchema.safeParse(Object.fromEntries(await request.formData())).data;
	} catch {
		return undefined;
	}
}

/**
 * Address of the visitor, as Cloudflare saw it.
 *
 * @param request - The visitor's request.
 * @returns The IP address.
 */
function clientIp(request: Request): string {
	return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

/** A rate-limit binding, reduced to what is used of it. */
interface Limiter {
	readonly limit: (options: { readonly key: string }) => Promise<{ readonly success: boolean }>;
}

/**
 * Asks a rate limiter, letting the request through if the limiter itself fails.
 *
 * @param limiter - The rate limiter.
 * @param key - Who to count the request against.
 * @returns Whether to go on.
 */
async function withinLimit(limiter: Limiter, key: string): Promise<boolean> {
	try {
		const { success } = await limiter.limit({ key });
		return success;
	} catch {
		return true;
	}
}

/**
 * Lowercase hex SHA-256 of a text.
 *
 * @param text - The text.
 * @returns The digest.
 */
async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return new Uint8Array(digest).toHex();
}

/**
 * Base64 SHA-256 of a text, as a Content-Security-Policy source needs it.
 *
 * @param text - The text.
 * @returns The digest.
 */
async function sha256Base64(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return new Uint8Array(digest).toBase64();
}

export type { FormFields };

export {
	PARTIAL_HEADER,
	REDIRECT_HEADER,
	clientIp,
	isOwnForm,
	isScripted,
	mergeCookies,
	readCookie,
	readCookies,
	readForm,
	redirect,
	sha256Base64,
	sha256Hex,
	withinLimit,
};
