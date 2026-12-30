import {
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
} from "#src/http.ts";
import { describe, expect, test } from "bun:test";

const ORIGIN = "https://provider.test";

function request(headers: Readonly<Record<string, string>>): Request {
	return new Request(ORIGIN, { headers, method: "POST" });
}

test("readCookies puts a header split by HTTP/2 back together", () => {
	expect(readCookies(request({ Cookie: "a=1; b=2, c=3" }))).toBe("a=1; b=2; c=3");
});

test("readCookie finds a cookie by its whole name", () => {
	const visit = request({ Cookie: "my-link=1; link=a=b; link2=3" });
	expect(readCookie(visit, "link")).toBe("a=b");
	expect(readCookie(visit, "other")).toBeUndefined();
});

test("mergeCookies lets new cookies win and keeps values with an equals sign", () => {
	const headers = new Headers();
	headers.append("Set-Cookie", "session=new==; Path=/; HttpOnly");
	const merged = mergeCookies("session=old; other=a=b", new Response(undefined, { headers }));
	expect(merged).toBe("session=new==; other=a=b");
});

describe("isOwnForm", () => {
	test.each([
		[{ "Sec-Fetch-Site": "same-origin" }, true],
		[{ "Sec-Fetch-Site": "same-site" }, false],
		[{ Origin: ORIGIN, "Sec-Fetch-Site": "cross-site" }, false],
		[{ Origin: ORIGIN }, true],
		[{ Origin: "https://evil.test" }, false],
		[{ Origin: "null" }, false],
		[{}, false],
	])("%o -> %p", (headers, expected) => {
		expect(isOwnForm(request(headers), ORIGIN)).toBe(expected);
	});
});

test("withinLimit lets people in when the limiter itself is broken", async () => {
	const broken = {
		limit: async (): Promise<never> => {
			await Promise.resolve();
			throw new Error("unavailable");
		},
	};
	expect(await withinLimit(broken, "key")).toBeTrue();
});

test("redirect hands over every cookie", () => {
	const answer = redirect(request({}), "/next", ["a=1", "b=2"]);
	expect(answer.status).toBe(302);
	expect(answer.headers.get("Location")).toBe("/next");
	expect(answer.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
});

test("redirect only names the address when the page script asks", () => {
	const answer = redirect(request({ "X-Partial": "1" }), "/next");
	expect(answer.status).toBe(200);
	expect(answer.headers.get("X-Auth-Redirect")).toBe("/next");
});

test("isScripted tells a page visit from a fetch", () => {
	expect(isScripted(request({}))).toBeFalse();
	expect(isScripted(request({ "Sec-Fetch-Mode": "navigate" }))).toBeFalse();
	expect(isScripted(request({ "Sec-Fetch-Mode": "cors" }))).toBeTrue();
});

test("readForm refuses uploads and bodies that are not forms", async () => {
	const upload = new FormData();
	upload.set("file", new File(["x"], "x.txt"));
	const body = new URLSearchParams({ email: "a@people.test" });
	const read = await Promise.all(
		[body, upload, "{}"].map(async (content) =>
			readForm(new Request(ORIGIN, { body: content, method: "POST" })),
		),
	);
	expect(read).toEqual([{ email: "a@people.test" }, undefined, undefined]);
});

test("clientIp reads Cloudflare's header", () => {
	expect(clientIp(request({ "CF-Connecting-IP": "192.0.2.1" }))).toBe("192.0.2.1");
	expect(clientIp(request({}))).toBe("unknown");
});

test("the digests match the published test vector", async () => {
	expect(await sha256Hex("abc")).toBe(
		"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
	);
	expect(await sha256Base64("abc")).toBe("ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=");
});
