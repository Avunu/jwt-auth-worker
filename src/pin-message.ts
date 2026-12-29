import { escapeHtml } from "./html.ts";
import type { Tenant } from "./tenant.ts";

/** A sign-in code and the site it is for. */
interface PinEmail {
	readonly pin: string;
	readonly tenant: Tenant;
}

/** The message itself, separate from sending it. */
interface PinMessage {
	readonly html: string;
	readonly subject: string;
	readonly text: string;
}

/**
 * Writes the email that carries a sign-in code. It has no link: the code is the only way in.
 *
 * @param email - The code and its site.
 * @returns The message.
 */
function renderPinEmail(email: PinEmail): PinMessage {
	const { pin, tenant } = email;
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
<p style="margin:0;font-size:13px;color:#666">Enter it on the sign-in page within 5 minutes. If you didn't try to sign in, you can ignore this email.</p>
</div>
</div>
</body>
</html>`,
		subject: `Your sign-in code: ${pin}`,
		text: `Your sign-in code for ${site} is: ${pin}

Enter it on the sign-in page within 5 minutes.

If you didn't try to sign in, you can ignore this email.`,
	};
}

export type { PinEmail, PinMessage };

export { renderPinEmail };
