# Changelog

## [5.1.0](https://github.com/Avunu/jwt-auth-worker/compare/v5.0.0...v5.1.0) (2027-01-01)


### Features

* sign in with Google, Microsoft, Facebook and LinkedIn ([#11](https://github.com/Avunu/jwt-auth-worker/issues/11)) ([ca7eb96](https://github.com/Avunu/jwt-auth-worker/commit/ca7eb96e9da2f0e2ee25164a5a653d4a3f8e025b))

## [5.0.0](https://github.com/Avunu/jwt-auth-worker/compare/v4.0.2...v5.0.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* bindings, secrets and the subject of every user change, and the link in the email works only in the browser that asked for it. See "Moving from version 4" in the README.

### Features

* keep answering at version 4's addresses ([#9](https://github.com/Avunu/jwt-auth-worker/issues/9)) ([5a4d875](https://github.com/Avunu/jwt-auth-worker/commit/5a4d8753aa7723660258f09adaffd8d5df5f9f5d))
* rebuild the provider on Better Auth ([6dfb238](https://github.com/Avunu/jwt-auth-worker/commit/6dfb238bb9bb41e49a34dadd081898945a6f0089))
* sign in with one click from the email ([#6](https://github.com/Avunu/jwt-auth-worker/issues/6)) ([312555a](https://github.com/Avunu/jwt-auth-worker/commit/312555a24324c6fccdad9763d84c59d173b9d4ee))


### Bug Fixes

* **deps:** bump miniflare ([eace726](https://github.com/Avunu/jwt-auth-worker/commit/eace72627d7486f050d38db66a7514f0708f5216))
* **deps:** bump miniflare from 5.20260815.0-alpha to 5.20261217.1 in the bun group ([e5c0916](https://github.com/Avunu/jwt-auth-worker/commit/e5c09168d10dcf6075c0f0cb053860e26363691c))
* **deps:** bump the npm group in /worker with 3 updates ([#193](https://github.com/Avunu/jwt-auth-worker/issues/193)) ([0f56f9e](https://github.com/Avunu/jwt-auth-worker/commit/0f56f9e4cfd4f7baec57ee3e7ad0d9adf242ac9d))
* **deps:** bump wrangler in /worker in the npm group ([#191](https://github.com/Avunu/jwt-auth-worker/issues/191)) ([e3f445b](https://github.com/Avunu/jwt-auth-worker/commit/e3f445b7d53c79b4264d4400e6a5f054a52b14b3))

## [4.0.2](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v4.0.1...jwt-auth-worker-v4.0.2) (2026-10-09)


### Bug Fixes

* **worker:** answer HEAD probes of /authorize without opening a flow ([#112](https://github.com/Avunu/wordpress-jwt-auth/issues/112)) ([60b3e71](https://github.com/Avunu/wordpress-jwt-auth/commit/60b3e71c1b9e813c78b81cd77b8e5e3944c1b222))

## [4.0.1](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v4.0.0...jwt-auth-worker-v4.0.1) (2026-10-09)


### Bug Fixes

* **ci:** restore worker check ([d2b3709](https://github.com/Avunu/wordpress-jwt-auth/commit/d2b3709e5f38a4e6ee166bdf076a2ea824680254))
* **worker:** keep a script's request from breaking an open sign-in ([#110](https://github.com/Avunu/wordpress-jwt-auth/issues/110)) ([078a51e](https://github.com/Avunu/wordpress-jwt-auth/commit/078a51ea76bdd9705d952455fd1eac996bf9cb25))

## [4.0.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v3.0.0...jwt-auth-worker-v4.0.0) (2026-08-14)


### ⚠ BREAKING CHANGES

* POST /authorize now requires a `flow` field matching the flow cookie, and rejects a non-empty client_secret. Sign-ins already on screen across the deploy must be reloaded.

### Bug Fixes

* close five findings from the security audit ([c00c111](https://github.com/Avunu/wordpress-jwt-auth/commit/c00c1115846ecb07fc27dac7b7baff7e9cac37c1))
* require a verified address to adopt an account, and cap PIN guessing per identity ([c3d764d](https://github.com/Avunu/wordpress-jwt-auth/commit/c3d764dbb7aece91772712c4964d6e2c7db87854))

## [3.0.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v2.0.0...jwt-auth-worker-v3.0.0) (2026-08-13)


### ⚠ BREAKING CHANGES

* **worker:** the POST /authorize body field `action` is now `step`. Both sides ship together, so only sign-ins already on-screen across the deploy are affected; they recover by reloading.

### Bug Fixes

* **worker:** stop a form field shadowing the form's own action URL ([570c83a](https://github.com/Avunu/wordpress-jwt-auth/commit/570c83a802027d19815440026efa8accf8b8b447))

## [2.0.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v1.0.2...jwt-auth-worker-v2.0.0) (2026-08-13)


### ⚠ BREAKING CHANGES

* **worker:** the ui.ts page builders now return a Screen rather than a Response, and finishRedirect/completeSignIn/alreadyUsed take the Request so they can tell an enhanced submission from a navigation.

### Features

* **worker:** submit the sign-in forms over fetch instead of navigating ([8d813ab](https://github.com/Avunu/wordpress-jwt-auth/commit/8d813abe9914563981b4f1e4e8e9dab0e45675a3))

## [1.0.2](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v1.0.1...jwt-auth-worker-v1.0.2) (2026-08-13)


### Bug Fixes

* **worker:** drop the two response headers that can break a browser sign-in ([0fd2d10](https://github.com/Avunu/wordpress-jwt-auth/commit/0fd2d108d8742f2dfbddbc73526a7b204d5a4923))
* **worker:** explain a re-submitted code instead of blaming the session ([3d24c0d](https://github.com/Avunu/wordpress-jwt-auth/commit/3d24c0d0b791abe9650567a142fb4592e18c24bf))

## [1.0.1](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v1.0.0...jwt-auth-worker-v1.0.1) (2026-08-12)


### Bug Fixes

* **worker:** keep the flow cookie alive longer than the flow itself ([320fde8](https://github.com/Avunu/wordpress-jwt-auth/commit/320fde85c080ef149eeac4d9fe0e404ba95161fc))
* **worker:** keep the flow cookie alive longer than the flow itself ([01fb5c3](https://github.com/Avunu/wordpress-jwt-auth/commit/01fb5c33a9ca4fcf8ee921a54375ab9f1bb85210))
* **worker:** stop the session tests racing the wall clock ([b67a4eb](https://github.com/Avunu/wordpress-jwt-auth/commit/b67a4eb244c698dd6577d0fa81ca1d392e6102cc))

## [1.0.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v0.3.0...jwt-auth-worker-v1.0.0) (2026-08-10)


### ⚠ BREAKING CHANGES

* **worker:** the AppConfig type export is replaced by ProviderConfig and WorkerConfig, signIdToken now takes a tenant, and the flow cookie is renamed to __Host-wp_auth_flow, which invalidates logins in flight across a deploy.

### Features

* **worker:** serve many sites from one issuer, with cross-site SSO ([5caacdd](https://github.com/Avunu/wordpress-jwt-auth/commit/5caacdd9434819f460e7a64667031a5a49622b37))

## [0.3.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v0.2.0...jwt-auth-worker-v0.3.0) (2026-07-14)


### Features

* **worker:** change email auth path ([b62dbb5](https://github.com/Avunu/wordpress-jwt-auth/commit/b62dbb548d0d4b343be8b2905e17be77108b7b15))

## [0.2.0](https://github.com/Avunu/wordpress-jwt-auth/compare/jwt-auth-worker-v0.1.0...jwt-auth-worker-v0.2.0) (2026-07-11)


### Features

* cloudflare worker ([254c7d3](https://github.com/Avunu/wordpress-jwt-auth/commit/254c7d3e403f3b75a9f4fa98e30d2a7a75074d37))
