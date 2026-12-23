# SAM NEWS — Independent Authentication Migration Plan

## Current verified architecture

- The browser starts login from `client/src/const.ts` and redirects to the Manus OAuth portal.
- `server/_core/oauth.ts` handles `/api/oauth/callback`, exchanges the authorization code with Manus, and creates the session cookie.
- `server/_core/sdk.ts` verifies a JWT whose signing secret is `MANUS_JWT_SECRET` and whose `appId` must match `MANUS_PROJECT_ID`. Authentication also calls Manus to synchronize a user that is missing from the local database.
- `client/src/_core/hooks/useAuth.ts` calls `auth.me` and `auth.logout`; the admin page starts Manus login when there is no signed-in user.
- `adminProcedure` grants access only when the database user has `role === "admin"`.
- `users.openId` is the stable identity key. `OWNER_OPEN_ID` can promote that existing identity to admin during an upsert. Existing roles are otherwise retained by the upsert logic.

## Non-negotiable data and access safeguards

1. Do not delete or rewrite existing `users` rows, `openId` values, roles, articles, comments, reactions, sources, subscribers, or site settings.
2. Do not change `OWNER_OPEN_ID`, `MANUS_PROJECT_ID`, or `MANUS_JWT_SECRET` on the current production deployment as part of preparation.
3. Do not remove the Manus callback or login button until a replacement has passed staging tests and the owner has verified administrator access.
4. Never create an administrator merely because a user knows an email address or signs up. First-admin enrollment must be a one-time, server-side controlled operation.
5. Passwords, password hashes, signing secrets, recovery codes, and database credentials must never be committed to Git or pasted into chat.

## Recommended independent design

Use a local, server-side administrator identity and email one-time-code (OTP) flow for the independent deployment, while retaining legacy user records for audit/history. This matches the owner's selected sign-in method: a short-lived code sent to the verified owner mailbox, not a password and not a fixed code in source control.

- Allow only the preconfigured owner address (`ADMIN_EMAIL`, configured privately in Railway) to request a code. Do not promote users or grant access merely because someone submits that address.
- Generate a cryptographically random six-digit code with Node `crypto`; store only an HMAC/hash of it, bind it to the normalized email and purpose, and enforce a short expiry, single use, resend cooldown, and attempt limit.
- Deliver the code through the existing Resend integration (`RESEND_API_KEY`, `MAIL_FROM`). Return a generic response so the endpoint does not disclose whether an address is authorized; never log or return the code.
- On successful verification, issue a high-entropy opaque session token, store only its hash in a dedicated session table, and set an HttpOnly, Secure, SameSite=Lax cookie. Support expiry, logout/revocation, and rotation.
- Protect OTP endpoints with origin/CSRF checks, per-IP and per-address rate limits, and audit events that never include codes or tokens.
- Keep all admin API authorization on the server. The browser may display/hide controls, but that is never the security boundary.
- Preserve existing `users` rows and roles. Link the new verified owner identity to the existing administrator record only through an explicit one-time server-side provisioning step; do not infer or rewrite legacy `openId` values.
- Public reader interactions remain anonymous as they are today; they do not need a login account.

## Safe implementation sequence

1. Build the new auth module and database migration on this branch only. Keep Manus auth available as a temporary fallback in staging.
2. Add tests for password verification, wrong-password handling, session expiry/revocation, CSRF, rate limiting, and admin-vs-user authorization.
3. Verify an admin can sign in, publish/edit a test story, moderate a test comment, and sign out on a staging database copied from a backup.
4. Verify existing article and user counts/roles before and after staging migration.
5. Only after the owner confirms successful access, plan production backup, deployment, and a reversible cutover. Keep the old Manus site and credentials intact until independent production is proven.

## Current status

This commit documents the verified login flow and safe target design only. No authentication behavior, production database, user role, password, secret, DNS record, or live site has been changed.
