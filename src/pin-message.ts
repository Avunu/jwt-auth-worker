import { DEFAULT_ACCENT, escapeHtml } from "./html.ts";
import type { Tenant } from "./tenant.ts";

/** A sign-in code and the site it is for. */
interface PinEmail {
	readonly pin: string;
	readonly tenant: Tenant;
	/** Signs in with one click, in the browser that asked for the code only. */
	readonly url: string;
}

/** The message itself, separate from sending it. */
interface PinMessage {
	readonly html: string;
	readonly subject: string;
	readonly text: string;
}

/**
 * Writes the email that carries a sign-in code and link.
 *
 * @param email - The code and its site.
 * @returns The message.
 */
function renderPinEmail(email: PinEmail): PinMessage {
	const { pin, tenant, url } = email;
	const accent = tenant.accentColor ?? DEFAULT_ACCENT;
	const site = tenant.displayName;
	return {
		html: `<!doctype html>
<html lang="en">
<body style="margin:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a">
<div style="max-width:480px;margin:0 auto;padding:32px 20px">
<div style="background:#fff;border-radius:12px;padding:32px">
<p style="margin:0 0 8px;font-size:14px;color:#666">Sign in to ${escapeHtml(site)}</p>
<p style="margin:0 0 4px;font-size:14px">Your code is:</p>
<p style="margin:0 0 20px;font-size:40px;font-weight:700;letter-spacing:8px;font-family:ui-monospace,Menlo,monospace">${escapeHtml(pin)}</p>
<p style="margin:0 0 12px;font-size:14px">Enter it on the sign-in page, or if you're in the same browser:</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#fff;background:${escapeHtml(accent)};border-radius:8px;text-decoration:none">Sign in</a></p>
<p style="margin:0;font-size:13px;color:#666">Both work for 5 minutes. If you didn't try to sign in, you can ignore this email.</p>
</div>
</div>
</body>
</html>`,
		subject: `Your sign-in code: ${pin}`,
		text: `Your sign-in code for ${site} is: ${pin}

Enter it on the sign-in page, or open this link in the same browser:
${url}

Both work for 5 minutes. If you didn't try to sign in, you can ignore this email.`,
	};
}

export type { PinEmail, PinMessage };

export { renderPinEmail };
