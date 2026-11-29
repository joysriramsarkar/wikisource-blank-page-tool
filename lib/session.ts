import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { CompactEncrypt, compactDecrypt } from "jose";
import type { OAuthSession } from "./types";

const COOKIE_NAME = "ws_session";
const STATE_COOKIE = "ws_oauth_state";
const SESSION_HOURS = 8;
const REFRESH_SESSION_DAYS = 7;
const STATE_MINUTES = 10;

export interface OAuthState {
  state: string;
  wiki: string;
  redirectUri: string;
  iat: number;
  exp: number;
}

function sessionKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET is required in production");
    }
    return createHash("sha256")
      .update("dev-only-insecure-secret-change-me-before-deploying")
      .digest();
  }
  return createHash("sha256").update(secret).digest();
}

async function encrypt(value: unknown): Promise<string> {
  return new CompactEncrypt(new TextEncoder().encode(JSON.stringify(value)))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .encrypt(sessionKey());
}

async function decrypt<T>(value: string): Promise<T | null> {
  try {
    const { plaintext } = await compactDecrypt(value, sessionKey());
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function getSession(): Promise<OAuthSession | null> {
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;
  if (!value) return null;
  const parsed = await decrypt<OAuthSession>(value);
  if (!parsed || parsed.v !== 2) return null;
  if (!parsed.username || !parsed.accessToken) return null;
  if (parsed.exp && parsed.exp < Date.now()) return null;
  return parsed;
}

export async function setSession(
  session: Omit<OAuthSession, "v" | "iat" | "exp">,
): Promise<void> {
  const now = Date.now();
  const lifetime = session.refreshToken
    ? REFRESH_SESSION_DAYS * 24 * 60 * 60 * 1000
    : Math.max(
        60_000,
        Math.min(SESSION_HOURS * 60 * 60 * 1000, session.expiresAt - now),
      );
  const payload: OAuthSession = {
    v: 2,
    ...session,
    iat: now,
    exp: now + lifetime,
  };
  const jwt = await encrypt(payload);

  const store = await cookies();
  store.set(COOKIE_NAME, jwt, cookieOptions(Math.floor(lifetime / 1000)));
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function setOAuthState(value: Omit<OAuthState, "iat" | "exp">): Promise<void> {
  const now = Date.now();
  const payload: OAuthState = {
    ...value,
    iat: now,
    exp: now + STATE_MINUTES * 60 * 1000,
  };
  const store = await cookies();
  store.set(STATE_COOKIE, await encrypt(payload), cookieOptions(STATE_MINUTES * 60));
}

export async function takeOAuthState(): Promise<OAuthState | null> {
  const store = await cookies();
  const value = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);
  if (!value) return null;
  const parsed = await decrypt<OAuthState>(value);
  if (!parsed || !parsed.state || parsed.exp < Date.now()) return null;
  return parsed;
}
