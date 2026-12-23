# SAM NEWS — GitHub administrator authentication

## Selected administrator
- GitHub login: `kayandesig-eng`
- GitHub numeric ID: `323371272` (verified from the connected GitHub account and confirmed by the owner).
- Only this numeric ID is authorized. Username and email are not used as authorization criteria.

## Required Railway variables
Set these privately on the `sam-news` service:
- `GITHUB_CLIENT_ID`: Client ID shown on the GitHub OAuth App page.
- `GITHUB_CLIENT_SECRET`: generated Client Secret; never commit or share it.
- `GITHUB_CALLBACK_URL`: `https://sam-news-sam-news-staging.up.railway.app/api/auth/github/callback`
- `ADMIN_GITHUB_ID`: `323371272`
- `GITHUB_SESSION_SECRET`: a newly generated random secret with at least 32 bytes of entropy.

Do not put secret values in GitHub, source files, screenshots, or chat.

## Flow implemented on the staging branch
1. Browser login navigates to `/api/auth/github`.
2. Server creates a random one-time state cookie and redirects to GitHub OAuth.
3. Callback validates state, exchanges the code server-to-server, and reads the authenticated GitHub numeric ID.
4. Only the configured numeric ID is provisioned as the local admin identity (`github:<id>`).
5. A seven-day HS256 session is issued in an HttpOnly, Secure, SameSite=Lax cookie.
6. The API validates the signature, configured GitHub ID, and local admin role on every request. Logout clears the GitHub session cookie.
7. Existing Manus authentication remains as a temporary staging fallback; remove it only after the independent staging flow and legacy access transition are verified.

## Data safeguards
- Existing users, openIds, roles, articles, comments, reactions, sources, subscribers, and settings are not deleted or rewritten.
- A new GitHub identity row is created/promoted only after the OAuth callback verifies the exact configured numeric ID.
- No OTP flow is part of the selected design. Previously added OTP tables/migration are unused legacy schema and are intentionally left untouched to avoid destructive migration changes.

## Verification still required
- Configure the five Railway variables.
- Trigger a fresh Railway deployment from `sam-news-independent-hosting`.
- Verify allowed GitHub account login, denied other account, session persistence, logout, and admin actions against a staging database.
- Run typecheck, build, tests, and review the resulting CI status.
- Do not merge PR #2, switch production, or alter DNS until all checks and a restorable database backup are confirmed.
