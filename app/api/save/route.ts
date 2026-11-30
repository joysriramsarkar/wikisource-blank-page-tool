import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/api";
import {
  WikiClient,
  WikiError,
  buildBlankContent,
  excerpt,
  isBlankContent,
  normalizeWiki,
  parseQuality,
  setQualityZero,
  toAsciiDigits,
} from "@/lib/mediawiki";
import { refreshTokens, tokenExpiry } from "@/lib/oauth";
import { getSession, setSession } from "@/lib/session";
import type { OAuthSession } from "@/lib/types";

export const maxDuration = 60;

const DEFAULT_SUMMARY = "নির্ঘণ্ট অনুযায়ী লেখাবিহীন পাতা চিহ্নিত করা হলো";

function cleanSummary(value: unknown): string {
  const summary = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  return summary || DEFAULT_SUMMARY;
}

async function persistTokens(session: OAuthSession, accessToken: string, refreshToken: string | null, expiresAt: number): Promise<OAuthSession> {
  await setSession({
    origin: session.origin,
    username: session.username,
    accessToken,
    refreshToken,
    expiresAt,
  });
  return { ...session, accessToken, refreshToken, expiresAt };
}

async function refreshIfNeeded(session: OAuthSession): Promise<OAuthSession> {
  if (session.expiresAt > Date.now() + 60_000 || !session.refreshToken) return session;
  try {
    const tokens = await refreshTokens(session.refreshToken);
    return await persistTokens(
      session,
      tokens.access_token,
      tokens.refresh_token ?? session.refreshToken,
      tokenExpiry(tokens),
    );
  } catch (error) {
    console.error("OAuth token refresh failed", error);
    return session;
  }
}

function isAuthError(error: unknown): boolean {
  if (!(error instanceof WikiError)) return false;
  if (error.code === "assertuserfailed" || error.code === "notloggedin") return true;
  if (error.code === "mwoauth-invalid-authorization") return true;
  const status = (error.details as { status?: number } | undefined)?.status;
  return error.code === "http" && status === 401;
}

export async function POST(request: Request): Promise<NextResponse> {
  const data = await readJson(request);
  const origin = String(data.origin ?? "");
  const indexTitle = String(data.indexTitle ?? "");
  const pageTitle = String(data.pageTitle ?? "");
  const number = Number(data.num ?? 0);
  const dryRun = data.dryRun !== false;
  const summary = cleanSummary(data.summary);

  if (!origin || !indexTitle || !pageTitle || !Number.isInteger(number) || number < 1) {
    return NextResponse.json(
      { error: "পাতার তথ্য অসম্পূর্ণ।", code: "bad-input" },
      { status: 400 },
    );
  }

  let session = await getSession();
  if (!session) {
    return NextResponse.json(
      {
        error: "সেভ করার আগে উইকিমিডিয়া অ্যাকাউন্ট দিয়ে লগইন করুন।",
        code: "login-required",
      },
      { status: 401 },
    );
  }
  session = await refreshIfNeeded(session);

  let normalizedOrigin: string;
  try {
    normalizedOrigin = normalizeWiki(origin);
  } catch (error) {
    return jsonError(error);
  }

  try {
    // Reads are public; use a token only for the edit itself so an expired
    // token does not break dry-runs or page checks.
    const reader = new WikiClient(normalizedOrigin);
    const site = await reader.init();
    const base = indexTitle.split(":").slice(1).join(":");
    if (!base) {
      return NextResponse.json(
        { error: "নির্ঘণ্টের নাম ঠিক নয়।", code: "bad-index" },
        { status: 400 },
      );
    }
    const localizedPrefix = `${site.nsPage}:${base}/`;
    const canonicalPrefix = `Page:${base}/`;
    let suffix: string;
    if (pageTitle.startsWith(localizedPrefix)) {
      suffix = pageTitle.slice(localizedPrefix.length);
    } else if (pageTitle.startsWith(canonicalPrefix)) {
      suffix = pageTitle.slice(canonicalPrefix.length);
    } else {
      return NextResponse.json(
        { error: "পাতাটি এই নির্ঘণ্টের অন্তর্ভুক্ত নয়।", code: "bad-title" },
        { status: 400 },
      );
    }
    if (!/^[0-9০-৯]+$/.test(suffix) || Number(toAsciiDigits(suffix)) !== number) {
      return NextResponse.json(
        { error: "পাতার নম্বর ও শিরোনাম মিলছে না।", code: "bad-title" },
        { status: 400 },
      );
    }

    const current = await reader.getPage(pageTitle);
    if (current.redirect) {
      return NextResponse.json({
        status: "skipped",
        message: "পাতাটি একটি পুনর্নির্দেশ; এটি বদলানো হয়নি।",
      });
    }

    let action: "create" | "update";
    let content: string;
    let baserevid: number | null = null;

    if (current.missing) {
      action = "create";
      content = buildBlankContent(session.username);
    } else {
      if (isBlankContent(current.content)) {
        const quality = parseQuality(current.content);
        if (quality.level === 0) {
          return NextResponse.json({
            status: "already_done",
            message: "পাতাটি আগেই লেখাবিহীন (লেভেল ০)।",
          });
        }
      } else {
        return NextResponse.json({
          status: "skipped",
          message: "পাতায় এখন লেখা আছে; নিরাপত্তার জন্য বদলানো হয়নি।",
          excerpt: excerpt(current.content ?? ""),
        });
      }
      action = "update";
      content = setQualityZero(current.content ?? "", session.username);
      baserevid = current.revid;
    }

    if (dryRun) {
      return NextResponse.json({
        status: "dry_run",
        action,
        title: pageTitle,
        level: current.missing ? null : parseQuality(current.content).level,
        content,
        message:
          action === "create"
            ? "নতুন পাতা তৈরি হবে।"
            : "pagequality লেভেল ০ করা হবে।",
      });
    }

    let editor = new WikiClient(normalizedOrigin, { accessToken: session.accessToken });
    // Verify the token and the real block state before touching any page.
    try {
      const info = await editor.userInfo();
      if (info.anon || !info.name) {
        return NextResponse.json(
          {
            error: "উইকিমিডিয়া টোকেনটি স্বীকৃত হয়নি; আবার লগইন করুন।",
            code: "login-expired",
          },
          { status: 401 },
        );
      }
      if (info.name !== session.username) {
        console.warn(`OAuth session user ${session.username} != API user ${info.name}`);
        return NextResponse.json(
          {
            error: "ভিন্ন উইকিমিডিয়া অ্যাকাউন্টে লগইন করা আছে; আবার লগইন করুন।",
            code: "wrong-user",
          },
          { status: 401 },
        );
      }
      if (info.blockinfo) {
        const reason = info.blockinfo.reason ? ` কারণ: ${info.blockinfo.reason}` : "";
        return NextResponse.json(
          {
            error: `উইকি বলছে এই অ্যাকাউন্ট সম্পাদনা থেকে ব্লকড।${reason}`,
            code: "blocked",
          },
          { status: 403 },
        );
      }
    } catch (error) {
      if (isAuthError(error)) {
        if (!session.refreshToken) throw error;
        const tokens = await refreshTokens(session.refreshToken);
        session = await persistTokens(
          session,
          tokens.access_token,
          tokens.refresh_token ?? session.refreshToken,
          tokenExpiry(tokens),
        );
        editor = new WikiClient(normalizedOrigin, { accessToken: session.accessToken });
      } else {
        throw error;
      }
    }

    let result;
    try {
      result = await editor.edit(pageTitle, content, summary, {
        create: action === "create",
        baserevid,
      });
    } catch (error) {
      if (!isAuthError(error) || !session.refreshToken) throw error;
      // The access token may have been revoked or expired early. Refresh once
      // and retry the edit with the new token.
      const tokens = await refreshTokens(session.refreshToken);
      session = await persistTokens(
        session,
        tokens.access_token,
        tokens.refresh_token ?? session.refreshToken,
        tokenExpiry(tokens),
      );
      editor = new WikiClient(normalizedOrigin, { accessToken: session.accessToken });
      result = await editor.edit(pageTitle, content, summary, {
        create: action === "create",
        baserevid,
      });
    }

    return NextResponse.json({
      status: "saved",
      action,
      title: pageTitle,
      newrevid: result?.newrevid,
      message:
        action === "create"
          ? "নতুন পাতা তৈরি হয়েছে।"
          : "লেখাবিহীন হিসেবে চিহ্নিত হয়েছে।",
    });
  } catch (error) {
    if (error instanceof WikiError) {
      if (isAuthError(error)) {
        return NextResponse.json(
          {
            error: "উইকিমিডিয়া লগইন শেষ হয়ে গেছে; আবার লগইন করুন।",
            code: "login-expired",
          },
          { status: 401 },
        );
      }
      if (
        error.code === "mwoauth-notauthorized" ||
        error.code === "permissiondenied" ||
        error.code === "session-page-restricted"
      ) {
        return NextResponse.json(
          {
            error:
              "OAuth অনুমতি যথেষ্ট নয়। অ্যাপটিতে editpage ও createeditmovepage অনুমতি দিয়ে আবার লগইন করুন।",
            code: error.code,
          },
          { status: 403 },
        );
      }
      if (error.code === "blocked" || error.code === "autoblocked") {
        const info = (error.details as { info?: string } | undefined)?.info;
        const ipBlocked =
          /open proxy|webhost|আইপি|IP address|অবরুদ্ধ পরিসীমা|global block/i.test(info ?? "");
        return NextResponse.json(
          {
            error: ipBlocked
              ? "এই সার্ভারের IP উইকিমিডিয়ায় হার্ড-ব্লকড (open proxy/webhost), তাই হোস্টেড সার্ভার থেকে সম্পাদনা সম্ভব নয়। টুলটি নিজের কম্পিউটারে চালালে (localhost:3000) আপনার নিজের IP দিয়ে সম্পাদনা কাজ করবে।"
              : info
                ? `উইকি সম্পাদনাটি আটকেছে: ${info}`
                : "আপনি এই উইকিতে সম্পাদনা থেকে ব্লকড; উইকিতে ব্লকের কারণ দেখুন।",
            code: error.code,
            details: info ? { info } : undefined,
          },
          { status: 403 },
        );
      }
    }
    return jsonError(error);
  }
}
