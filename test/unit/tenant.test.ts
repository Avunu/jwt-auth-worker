import { describe, expect, test } from "bun:test";
import { parseTenants } from "#src/tenant.ts";
import type { TenantInput } from "#src/tenant.ts";

const SITE: TenantInput = {
	clientId: "site",
	displayName: "Site",
	redirectUris: ["https://site.test/?callback=1"],
};
const HASH = "a".repeat(43);

describe("parseTenants", () => {
	test("fills in the safe defaults", () => {
		expect(parseTenants([SITE]).get("site")).toEqual({
			...SITE,
			pkce: true,
			postLogoutRedirectUris: [],
			sso: true,
		});
	});

	test("allows a client without PKCE only if it holds a secret", () => {
		expect(() => parseTenants([{ ...SITE, pkce: false }])).toThrow("clientSecretHash");
		const tenants = parseTenants([{ ...SITE, clientSecretHash: HASH, pkce: false }]);
		expect(tenants.get("site")?.pkce).toBeFalse();
	});

	test.each([
		["an empty list", []],
		["a callback without TLS", [{ ...SITE, redirectUris: ["http://site.test/"] }]],
		["a callback on this machine", [{ ...SITE, redirectUris: ["https://localhost:8080/"] }]],
		["no callbacks", [{ ...SITE, redirectUris: [] }]],
		[
			"an address that is not a web page as callback",
			[{ ...SITE, redirectUris: ["data:text/html,hello"] }],
		],
		["a colour that is more than a colour", [{ ...SITE, accentColor: "#fff}body{" }]],
		["a secret instead of its hash", [{ ...SITE, clientSecretHash: "hunter2" }]],
		["two tenants with one client id", [SITE, { ...SITE, redirectUris: ["https://b.test/"] }]],
		["two tenants with one callback", [SITE, { ...SITE, clientId: "other" }]],
	])("refuses %s", (_name, tenants) => {
		expect(() => parseTenants(tenants)).toThrow();
	});

	test("refuses a misspelt setting instead of ignoring it", () => {
		const misspelt = { ...SITE, ss0: false };
		expect(() => parseTenants([misspelt])).toThrow("ss0");
	});
});

test("forReturnAddress matches whole origins only", () => {
	const tenants = parseTenants([{ ...SITE, postLogoutRedirectUris: ["https://shop.test/"] }]);
	expect(tenants.forReturnAddress("https://site.test/anything")?.clientId).toBe("site");
	expect(tenants.forReturnAddress("https://shop.test/")?.clientId).toBe("site");
	expect(tenants.forReturnAddress("https://site.test.evil.test/")).toBeUndefined();
	expect(tenants.forReturnAddress("http://site.test/")).toBeUndefined();
	expect(tenants.forReturnAddress("/relative")).toBeUndefined();
});
