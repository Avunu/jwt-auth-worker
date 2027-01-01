# @avunu/jwt-auth-worker

Sign-in for a fleet of websites, on Cloudflare Workers. People enter their email address, receive a
6-digit code and a link, and are signed in at the site they came from. A deployment can also offer
Google, Microsoft, Facebook and LinkedIn. Sites talk to it with OpenID Connect, so
it works with the [`wordpress-jwt-auth`](https://github.com/Avunu/wordpress-jwt-auth) plugin, with
Frappe's Social Login Key, and with any other OIDC client.

[Better Auth](https://better-auth.com) does the protocol, the sessions, the keys and the codes. This
package adds the tenant list, the pages, the email, Turnstile and the per-address lockout.

This is the reusable part. Deployments live in their own repository.

## Deploy

```ts
import { createAuthWorker } from "@avunu/jwt-auth-worker";
import tenants from "./tenants.json";

export { LoginGuard } from "@avunu/jwt-auth-worker";
export default createAuthWorker({ tenants });
```

```jsonc
{
	"compatibility_flags": ["nodejs_compat"],
	"d1_databases": [
		{
			"binding": "DB",
			"database_name": "auth",
			"database_id": "…",
			"migrations_dir": "node_modules/@avunu/jwt-auth-worker/migrations",
		},
	],
	"durable_objects": { "bindings": [{ "name": "LOGIN_GUARD", "class_name": "LoginGuard" }] },
	"migrations": [{ "tag": "v1", "new_sqlite_classes": ["LoginGuard"] }],
	"ratelimits": [
		{ "name": "RL_EMAIL", "namespace_id": "1001", "simple": { "limit": 5, "period": 60 } },
		{ "name": "RL_IP", "namespace_id": "1002", "simple": { "limit": 30, "period": 60 } },
	],
	"send_email": [{ "name": "EMAIL" }],
}
```

Every binding is required. Rate limit namespaces are shared by the whole Cloudflare account, so give each
deployment its own `namespace_id`s. Run `wrangler d1 migrations apply DB --remote` before each deployment.

| Setting                 | Kind     | Meaning                                                           |
| ----------------------- | -------- | ----------------------------------------------------------------- |
| `ISSUER`                | variable | Public address of the worker, such as `https://auth.example.com`  |
| `FROM_EMAIL`            | variable | Sender of every code                                              |
| `TURNSTILE_SITE_KEY`    | variable | Turnstile widget                                                  |
| `TURNSTILE_SECRET_KEY`  | secret   | Turnstile widget                                                  |
| `AUTH_SECRET`           | secret   | 32 characters or more, for example from `openssl rand -base64 32` |
| `SESSION_IDLE_DAYS`     | variable | Days without a visit after which a session ends. 14 unless set    |
| `SESSION_ABSOLUTE_DAYS` | variable | Days after which a session ends regardless. 90 unless set         |

`AUTH_SECRET` encrypts the signing keys, which the worker creates itself and keeps in D1. Changing it
makes them unreadable and signs everybody out.

## Google, Microsoft, Facebook and LinkedIn

A provider's button appears once the deployment has both halves of its credentials. With one half it stays
hidden, so they can be added to a running worker in any order.

| Provider  | Variable              | Secret                    | Redirect address to register  |
| --------- | --------------------- | ------------------------- | ----------------------------- |
| Google    | `GOOGLE_CLIENT_ID`    | `GOOGLE_CLIENT_SECRET`    | `<ISSUER>/callback/google`    |
| Microsoft | `MICROSOFT_CLIENT_ID` | `MICROSOFT_CLIENT_SECRET` | `<ISSUER>/callback/microsoft` |
| Facebook  | `FACEBOOK_CLIENT_ID`  | `FACEBOOK_CLIENT_SECRET`  | `<ISSUER>/callback/facebook`  |
| LinkedIn  | `LINKEDIN_CLIENT_ID`  | `LINKEDIN_CLIENT_SECRET`  | `<ISSUER>/callback/linkedin`  |

- Google: a web application client. It needs no JavaScript origin.
- Microsoft: register for accounts in any organisation and personal accounts. A certificate can take the
  place of the secret, which Microsoft ends after two years at most: see below.
- Facebook: add Facebook Login, with the `email` and `public_profile` permissions.
- LinkedIn: add the product "Sign In with LinkedIn using OpenID Connect".

For a certificate at Microsoft, make one and give the worker both parts as the secret
`MICROSOFT_CERTIFICATE`. Upload only `microsoft.crt` to the app registration:

```bash
(umask 077; openssl req -x509 -newkey rsa:3072 -nodes -days 3650 -subj "/CN=auth.example.com" \
	-keyout microsoft.key -out microsoft.crt)
cat microsoft.key microsoft.crt | wrangler secret put MICROSOFT_CERTIFICATE
```

It wins over `MICROSOFT_CLIENT_SECRET` if both are set. Replace it before it expires: upload the new one,
change the secret, then remove the old one.

However somebody signs in, the same address is the same person. A provider is believed at once only
about mailboxes it runs itself: Gmail and Google Workspace, and personal Microsoft accounts at
`outlook.com`, `hotmail.com`, `live.com` and `msn.com`. Anybody else confirms the address with an
emailed code the first time, and again after `SESSION_ABSOLUTE_DAYS`. Otherwise the administrator of
any Microsoft organisation could sign in as anybody, and somebody who lost a company mailbox could keep
using the sites through an old LinkedIn account.

## Tenants

```jsonc
{
	"clientId": "example-site", // the `aud` of its tokens, which keeps one site's tokens useless at another
	"displayName": "Example Site", // shown on the pages and in the email
	"redirectUris": ["https://example.org/?jwt_auth_callback=1"], // matched exactly, public https only
	"postLogoutRedirectUris": [], // more addresses whose origin people may return to after signing out
	"replyToEmail": "info@example.org",
	"logoUrl": "https://example.org/logo.svg",
	"accentColor": "#2563eb",
	"sso": true, // false asks for a new code at every sign-in
	"pkce": true, // false only for a client that cannot send PKCE, which then needs a secret
	"clientSecretHash": "…", // for a client with a secret
}
```

Only the first three are required. The list is the only authority: a site removed from it is refused
from the next deployment on. An invalid list, an unknown setting, or two tenants sharing a client id or
callback fails the deployment.

### A Frappe site

Frappe sends a secret and no PKCE. Make a secret and its hash, put the hash in the tenant and the secret
in Frappe:

```bash
secret=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
echo "secret: $secret"
echo "clientSecretHash: $(printf %s "$secret" | openssl dgst -sha256 -binary | base64 | tr '+/' '-_' | tr -d '=')"
```

```jsonc
{
	"clientId": "erp",
	"clientSecretHash": "…",
	"displayName": "ERP",
	"pkce": false,
	"redirectUris": [
		"https://erp.example.org/api/method/frappe.integrations.oauth2_logins.custom/avunu",
	],
}
```

In the Social Login Key, use `/oauth2/authorize`, `/oauth2/token` and `/oauth2/userinfo` under the
issuer as base URL, `{"response_type": "code", "scope": "openid email profile"}` as auth URL data, and
`sub` as the user ID property.

## How it protects people

- A code works for 5 minutes, for 5 guesses, once, and only on the page that asked for it. Guesses are
  counted before they are checked, so sending many at once gains nothing.
- More than 10 wrong guesses at one address lock it for 1, then 5, 30 and 60 minutes, whatever number of
  codes or browsers they came from. Signing in, or a quiet hour, clears the count.
- The link in the email signs in with one click, but only in the browser that asked for the code. That
  browser holds the sign-in in a cookie, encrypted with a token only the email contains. A mail scanner,
  another device or somebody the email was forwarded to is told to use the code where it was asked for.
  The link submits the same code, so using either ends both.
- A provider's tokens and pictures are not stored, only its id of the account and the person's name.
- Codes, access tokens and client secrets are stored as hashes.
- A session is used silently only at sites the person has signed in to before. A new site asks first.
- The cookie is `__Host-`, `HttpOnly` and `Lax`. Forms are accepted from the worker's own pages only.
- Of Better Auth's routes, only the ones OIDC needs can be reached.

Asking for a new code replaces the previous one. Somebody who passes Turnstile can therefore make a code
that is on its way to another person useless, up to the limits above, but cannot use it.

## Moving from version 4

Version 5 is a rebuild. There is no automatic migration, and sessions do not carry over.

- `LoginFlow`, `UserSession` and `SIGNING_KEY` are gone. `DB` and `AUTH_SECRET` are new, and
  `LOGIN_GUARD`, `RL_EMAIL` and `RL_IP` are no longer optional.
- Tenants are passed to `createAuthWorker()` only. The `TENANTS`, `CLIENT_ID` and
  `ALLOWED_REDIRECT_URIS` variables are gone. Version 4 tenant files work unchanged.
- The link in the email needs no confirmation any more, but works only in the browser that asked for it.
- The `sub` of every person changes. The WordPress plugin and Frappe both match the existing account by
  its verified address and store the new one.
- The endpoints moved. `/authorize`, `/token` and `/logout` still work, because the WordPress plugin
  remembers them for 24 hours. New sites should use the addresses in the discovery document.

## Develop

Bun does everything: packages, builds and tests. The version is pinned in `.bun-version`.

```bash
bun install
bun run check           # formatting, lint, types and migrations
bun run test:coverage   # unit and page tests, and the real bundle in the Workers runtime
bun run build           # dist/, which is what gets published
cp .dev.vars.example .dev.vars && bun run dev
```

Lint has every oxlint category on, `nursery` included. `.oxlintrc.json` gives the reason for each rule
that is off. After upgrading Better Auth, `bun run schema` writes the next migration if it needs one.

Commits follow [Conventional Commits](https://www.conventionalcommits.org). Release Please turns them
into a release pull request, and merging that publishes to npm.
