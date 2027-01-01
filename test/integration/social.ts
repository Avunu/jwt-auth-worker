import { UnsecuredJWT } from "jose";
// oxlint-disable-next-line deslop/no-renamed-imports -- its own name would shadow the global Response.
import { Response as WorkerResponse } from "miniflare";
import { z } from "zod";

/** Microsoft's tenant id of personal accounts. */
const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad";

const SOCIAL_CREDENTIALS = {
	FACEBOOK_CLIENT_ID: "facebook-id",
	FACEBOOK_CLIENT_SECRET: "facebook-secret",
	GOOGLE_CLIENT_ID: "google-id",
	GOOGLE_CLIENT_SECRET: "google-secret",
	LINKEDIN_CLIENT_ID: "linkedin-id",
	LINKEDIN_CLIENT_SECRET: "linkedin-secret",
	MICROSOFT_CLIENT_ID: "microsoft-id",
	MICROSOFT_CLIENT_SECRET: "microsoft-secret",
};

const profileSchema: z.ZodType<Profile> = z.record(z.string(), z.union([z.string(), z.boolean()]));

/** What a provider would say about somebody. */
type Profile = Readonly<Record<string, boolean | string>>;

// The code a made-up provider hands out simply is the profile, and so is the access token.
function codeFor(profile: Profile): string {
	return Buffer.from(JSON.stringify(profile)).toString("base64url");
}

function profileOf(code: string): Profile {
	return profileSchema.parse(JSON.parse(Buffer.from(code, "base64url").toString()));
}

/** The parts of an outgoing request the made-up providers look at. */
interface Outgoing {
	readonly headers: { readonly get: (name: string) => string | null };
	readonly text: () => Promise<string>;
}

async function answerToken(request: Outgoing): Promise<WorkerResponse> {
	const form = new URLSearchParams(await request.text());
	// Exactly one way to prove who is asking, as the real ones insist.
	if (form.has("client_secret") === form.has("client_assertion")) {
		return WorkerResponse.json({ error: "invalid_client" }, { status: 401 });
	}
	const code = form.get("code") ?? "";
	const idToken = new UnsecuredJWT(profileOf(code)).encode();
	return WorkerResponse.json({ access_token: code, id_token: idToken, token_type: "Bearer" });
}

function answerDebugToken(token: string): WorkerResponse {
	const { id } = profileOf(token);
	return WorkerResponse.json({ data: { app_id: "facebook-id", is_valid: true, user_id: id } });
}

/**
 * Stands in for Google, Microsoft, Facebook and LinkedIn.
 *
 * @param address - Address the worker asked for.
 * @param request - Its request.
 * @returns The answer.
 */
async function answerAsProvider(address: string, request: Outgoing): Promise<WorkerResponse> {
	const { hostname, pathname, searchParams } = new URL(address);
	const bearer = (request.headers.get("Authorization") ?? "").replace("Bearer ", "");
	switch (`${hostname}${pathname}`) {
		case "oauth2.googleapis.com/token":
		case "login.microsoftonline.com/common/oauth2/v2.0/token": {
			return answerToken(request);
		}
		case "graph.facebook.com/v24.0/oauth/access_token":
		case "www.linkedin.com/oauth/v2/accessToken": {
			const code = new URLSearchParams(await request.text()).get("code") ?? "";
			return WorkerResponse.json({ access_token: code, token_type: "Bearer" });
		}
		case "graph.facebook.com/debug_token": {
			return answerDebugToken(searchParams.get("input_token") ?? "");
		}
		case "graph.facebook.com/me": {
			return WorkerResponse.json({
				...profileOf(bearer),
				picture: { data: { url: "https://p.test" } },
			});
		}
		case "api.linkedin.com/v2/userinfo": {
			return WorkerResponse.json(profileOf(bearer));
		}
		default: {
			return new WorkerResponse("unexpected request", { status: 502 });
		}
	}
}

export type { Profile };

export { answerAsProvider, codeFor, PERSONAL, SOCIAL_CREDENTIALS };
