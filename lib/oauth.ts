import { USER_AGENT } from "./mediawiki";

// Wikimedia OAuth 2.0 (authorization code flow). The OAuth endpoints live on
// meta.wikimedia.org and work for every Wikimedia wiki.
export const OAUTH_BASE = "https://meta.wikimedia.org/w/rest.php/oauth2";
export const OAUTH_AUTHORIZE_URL = `${OAUTH_BASE}/authorize`;
export const OAUTH_TOKEN_URL = `${OAUTH_BASE}/access_token`;

const OAUTH_TIMEOUT = 20_000;

export class OAuthError extends Error {
  code: string;
  details?: unknown;

  constructor(message: string, options: { code?: string; details?: unknown } = {}) {
    super(message);
    this.name = "OAuthError";
    this.code = options.code ?? "oauth-error";
    this.details = options.details;
  }
}

export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

export interface OAuthProfile {
  sub?: number;
  username?: string;
  groups?: string[];
  rights?: string[];
  blocked?: boolean;
  editcount?: number;
}

export function oauthConfigured(): boolean {
  return Boolean(process.env.OAUTH_CLIENT_ID && process.env.OAUTH_CLIENT_SECRET);
}

function oauthClient(): { id: string; secret: string } {
  const id = process.env.OAUTH_CLIENT_ID;
  const secret = process.env.OAUTH_CLIENT_SECRET;
  if (!id || !secret) {
    throw new OAuthError("সার্ভারে OAuth কনফিগার করা হয়নি।", {
      code: "oauth-unconfigured",
    });
  }
  return { id, secret };
}

/**
 * The redirect URI must exactly match the one registered for the OAuth
 * consumer. Prefer the explicit env value; otherwise derive it from the
 * incoming request origin.
 */
export function redirectUriFor(requestUrl: string): string {
  const configured = process.env.OAUTH_REDIRECT_URI;
  if (configured) return configured;
  return new URL("/api/oauth/callback", requestUrl).toString();
}

export function authorizeUrl(options: {
  redirectUri: string;
  state: string;
}): string {
  const { id } = oauthClient();
  const url = new URL(OAUTH_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", id);
  url.searchParams.set("redirect_uri", options.redirectUri);
  url.searchParams.set("state", options.state);
  // Wikimedia OAuth 2 only grants the scopes explicitly requested here. If
  // omitted, the token has basic/read rights and edits fail with
  // "session-page-restricted" ("not authorized ... using the current grant").
  const scope =
    process.env.OAUTH_SCOPE?.trim() || "editpage createeditmovepage";
  url.searchParams.set("scope", scope);
  return url.toString();
}

async function postToken(body: URLSearchParams): Promise<OAuthTokens> {
  const { id, secret } = oauthClient();
  body.set("client_id", id);
  body.set("client_secret", secret);

  let response: Response;
  try {
    response = await fetch(OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT),
      cache: "no-store",
    });
  } catch (error) {
    throw new OAuthError("উইকিমিডিয়ার OAuth সার্ভারে সংযোগ করা যায়নি।", {
      code: "oauth-network",
      details: String(error),
    });
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Keep raw text for diagnostics.
  }

  if (!response.ok) {
    const detail = data && typeof data === "object" ? data : text.slice(0, 300);
    throw new OAuthError("উইকিমিডিয়া OAuth টোকেন নেওয়া যায়নি।", {
      code: `oauth-http-${response.status}`,
      details: detail,
    });
  }
  const tokens = data as OAuthTokens | null;
  if (!tokens?.access_token) {
    throw new OAuthError("উইকিমিডিয়া OAuth থেকে বৈধ টোকেন পাওয়া যায়নি।", {
      code: "oauth-bad-token",
      details: data,
    });
  }
  return tokens;
}

export async function exchangeCode(options: {
  code: string;
  redirectUri: string;
}): Promise<OAuthTokens> {
  return postToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: options.code,
      redirect_uri: options.redirectUri,
    }),
  );
}

export async function refreshTokens(refreshToken: string): Promise<OAuthTokens> {
  return postToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

export async function fetchProfile(accessToken: string, origin: string): Promise<OAuthProfile> {
  // The token is only valid on the wiki/project the consumer is registered
  // for. Ask that wiki for the profile instead of meta (which returns
  // mwoauth-invalid-authorization-wrong-wiki for project-restricted apps).
  const profileUrl = new URL("/w/rest.php/oauth2/resource/profile", origin).toString();
  let response: Response;
  try {
    response = await fetch(profileUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT),
      cache: "no-store",
    });
  } catch (error) {
    throw new OAuthError("উইকিমিডিয়ার OAuth প্রোফাইল পাওয়া যায়নি।", {
      code: "profile-network",
      details: String(error),
    });
  }

  const text = await response.text();
  if (!response.ok) {
    throw new OAuthError("উইকিমিডিয়ার OAuth প্রোফাইল পাওয়া যায়নি।", {
      code: `profile-http-${response.status}`,
      details: text.slice(0, 300),
    });
  }
  const profile = JSON.parse(text) as OAuthProfile;
  if (!profile.username) {
    throw new OAuthError("OAuth প্রোফাইলে ব্যবহারকারীর নাম পাওয়া যায়নি।", {
      code: "profile-no-user",
      details: profile,
    });
  }
  return profile;
}

export function tokenExpiry(tokens: OAuthTokens): number {
  const seconds = Number(tokens.expires_in);
  const lifetime = Number.isFinite(seconds) && seconds > 0 ? seconds : 4 * 3600;
  return Date.now() + lifetime * 1000;
}
