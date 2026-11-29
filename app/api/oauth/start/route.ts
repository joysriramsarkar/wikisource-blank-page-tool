import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { DEFAULT_WIKI, normalizeWiki } from "@/lib/mediawiki";
import { authorizeUrl, oauthConfigured, redirectUriFor } from "@/lib/oauth";
import { setOAuthState } from "@/lib/session";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const home = new URL("/", url.origin);

  if (!oauthConfigured()) {
    home.searchParams.set("oauth", "unconfigured");
    return NextResponse.redirect(home);
  }

  let wiki = DEFAULT_WIKI;
  try {
    wiki = normalizeWiki(url.searchParams.get("wiki") || DEFAULT_WIKI);
  } catch {
    // Fall back to the default wiki for an informational origin.
  }

  try {
    const redirectUri = redirectUriFor(request.url);
    const state = randomBytes(32).toString("base64url");
    await setOAuthState({ state, wiki, redirectUri });
    return NextResponse.redirect(authorizeUrl({ redirectUri, state }));
  } catch (error) {
    console.error("OAuth start failed", error);
    home.searchParams.set("oauth", "error");
    return NextResponse.redirect(home);
  }
}
