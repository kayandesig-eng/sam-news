import { COOKIE_NAME, ONE_YEAR_MS, OAUTH_STATE_COOKIE, decodeOAuthState } from "@shared/const";
import { parse as parseCookieHeader } from "cookie";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";
import { ENV } from "./env";
import { SignJWT } from "jose";

const GITHUB_STATE_COOKIE = "sam_github_oauth_state";
const GITHUB_SESSION_COOKIE = "sam_admin_session";
function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}
function secureCookieOptions() {
  return { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };
}
function constantTimeEqual(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function githubConfigReady() {
  return Boolean(ENV.githubClientId && ENV.githubClientSecret && ENV.githubCallbackUrl &&
    /^\d+$/.test(ENV.adminGithubId) && ENV.githubSessionSecret.length >= 32);
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/auth/github", (_req: Request, res: Response) => {
    if (!githubConfigReady()) {
      res.status(503).send("GitHub sign-in is not configured. Set the required Railway variables.");
      return;
    }
    const state = randomBytes(32).toString("hex");
    res.cookie(GITHUB_STATE_COOKIE, state, { ...secureCookieOptions(), maxAge: 10 * 60 * 1000 });
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", ENV.githubClientId);
    url.searchParams.set("redirect_uri", ENV.githubCallbackUrl);
    url.searchParams.set("scope", "read:user user:email");
    url.searchParams.set("state", state);
    res.redirect(302, url.toString());
  });

  app.get("/api/auth/github/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    const expected = parseCookieHeader(req.headers.cookie ?? "")[GITHUB_STATE_COOKIE];
    res.clearCookie(GITHUB_STATE_COOKIE, secureCookieOptions());
    if (!githubConfigReady() || !code || !state || !expected || !constantTimeEqual(state, expected)) {
      res.status(403).send("Invalid or expired GitHub authorization state.");
      return;
    }
    try {
      const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ client_id: ENV.githubClientId, client_secret: ENV.githubClientSecret, code, redirect_uri: ENV.githubCallbackUrl }),
      });
      if (!tokenResponse.ok) throw new Error("GitHub token exchange failed");
      const tokenData = await tokenResponse.json() as { access_token?: string; error?: string };
      if (!tokenData.access_token) throw new Error("GitHub did not return an access token");
      const profileResponse = await fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "SAM-NEWS" },
      });
      if (!profileResponse.ok) throw new Error("GitHub profile lookup failed");
      const profile = await profileResponse.json() as { id?: number; login?: string; name?: string | null };
      if (!profile.id || String(profile.id) !== ENV.adminGithubId) {
        res.status(403).send("هذا الحساب غير مخوّل لإدارة سام نيوز.");
        return;
      }
      const openId = `github:${profile.id}`;
      await db.upsertUser({
        openId, name: profile.name || profile.login || "SAM NEWS Admin",
        loginMethod: "github", role: "admin", lastSignedIn: new Date(),
      });
      const secret = new TextEncoder().encode(ENV.githubSessionSecret);
      const session = await new SignJWT({ githubId: String(profile.id), openId, name: profile.name || profile.login || "SAM NEWS Admin" })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuedAt()
        .setExpirationTime("7d")
        .sign(secret);
      res.cookie(GITHUB_SESSION_COOKIE, session, { ...secureCookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[GitHub OAuth] Callback failed:", error instanceof Error ? error.message : "unknown error");
      res.status(502).send("تعذر إكمال تسجيل الدخول عبر GitHub. حاول مرة أخرى.");
    }
  });

  // Keep legacy Manus OAuth available only as a temporary compatibility route.
  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    if (!code || !state) { res.status(400).json({ error: "code and state are required" }); return; }
    const { nonce } = decodeOAuthState(state);
    const expectedNonce = parseCookieHeader(req.headers.cookie ?? "")[OAUTH_STATE_COOKIE];
    if (!nonce || nonce !== expectedNonce) { res.status(403).json({ error: "invalid oauth state" }); return; }
    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/", secure: true, sameSite: "none" });
    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      if (!userInfo.openId) { res.status(400).json({ error: "openId missing from user info" }); return; }
      await db.upsertUser({ openId: userInfo.openId, name: userInfo.name || null, email: userInfo.email ?? null, loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null, lastSignedIn: new Date() });
      const sessionToken = await sdk.createSessionToken(userInfo.openId, { name: userInfo.name || "", expiresInMs: ONE_YEAR_MS });
      res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(req), maxAge: ONE_YEAR_MS });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}
