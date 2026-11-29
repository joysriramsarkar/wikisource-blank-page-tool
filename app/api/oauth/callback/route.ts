import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { exchangeCode, fetchProfile, tokenExpiry } from "@/lib/oauth";
import { setSession, takeOAuthState } from "@/lib/session";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const home = new URL("/", url.origin);
  const fail = (reason: string): NextResponse => {
    home.searchParams.set("oauth", reason);
    return NextResponse.redirect(home);
  };

  const errorParam = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = await takeOAuthState();

  if (errorParam) return fail(errorParam === "access_denied" ? "denied" : "error");
  if (!saved || !state || !sameState(saved.state, state) || !code) return fail("state");

  try {
    const tokens = await exchangeCode({ code, redirectUri: saved.redirectUri });
    const profile = await fetchProfile(tokens.access_token, saved.wiki);
    if (profile.blocked) return fail("blocked");

    await setSession({
      origin: saved.wiki,
      username: String(profile.username),
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      expiresAt: tokenExpiry(tokens),
    });
    return fail("success");
  } catch (error) {
    console.error("OAuth callback failed", error);
    return fail("error");
  }
}
