import { expect, test } from "bun:test";
import { parseTenants } from "#src/tenant.ts";
import { renderPinEmail } from "#src/pin-message.ts";

test("a site's name cannot add markup to the email", () => {
	const tenant = parseTenants([
		{
			clientId: "site",
			displayName: `<img src="x">`,
			redirectUris: ["https://site.test/"],
		},
	]).get("site");
	if (tenant === undefined) {
		throw new Error("The tenant was not registered.");
	}
	const { html, text } = renderPinEmail({
		pin: "123456",
		tenant,
		url: "https://auth.test/link?token=t",
	});
	expect(html).not.toContain("<img");
	expect(html).toContain("&lt;img src=&quot;x&quot;&gt;");
	expect(html).toContain('href="https://auth.test/link?token=t"');
	expect(text).toContain("123456");
	expect(text).toContain("https://auth.test/link?token=t");
});
