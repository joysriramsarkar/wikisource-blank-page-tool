import { NextResponse } from "next/server";
import { clearSession } from "@/lib/session";

export async function POST(): Promise<NextResponse> {
  // OAuth access tokens cannot be revoked from here; clearing the encrypted
  // session cookie removes them from this browser. Users can revoke the app at
  // Special:OAuthManageMyGrants on any Wikimedia wiki.
  await clearSession();
  return NextResponse.json({ ok: true });
}
