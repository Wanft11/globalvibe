import { NextRequest, NextResponse } from "next/server";
import { encryptSession, ZHIHU_SESSION_COOKIE } from "@/lib/zhihu-auth";
import { zhihuOAuthConfig } from "@/lib/zhihu-oauth-config";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("authorization_code") ?? req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const storedState = req.cookies.get("gv_zhihu_oauth_state")?.value;

  if (!code || !state || state !== storedState) {
    return NextResponse.redirect(new URL("/?auth_error=invalid_state", req.nextUrl.origin));
  }

  const config = zhihuOAuthConfig();
  if (!config) return NextResponse.redirect(new URL("/?auth_error=not_configured", req.nextUrl.origin));

  try {
    // 1. Exchange authorization code for short-lived access token
    const tokenRes = await fetch("https://openapi.zhihu.com/access_token", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        app_id: config.appId,
        app_key: config.appKey,
        redirect_uri: config.redirectUri,
        code,
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL("/?auth_error=token_exchange_failed", req.nextUrl.origin));
    }

    const tokenData = await tokenRes.json();
    const accessToken: string | undefined = tokenData.access_token;
    if (!accessToken) {
      return NextResponse.redirect(new URL("/?auth_error=missing_token", req.nextUrl.origin));
    }

    // 2. Fetch minimal user profile and immediately discard access token
    const userRes = await fetch(config.profileUrl, {
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userRes.ok) {
      return NextResponse.redirect(new URL("/?auth_error=profile_fetch_failed", req.nextUrl.origin));
    }

    const userData = await userRes.json();
    if (!userData.uid && !userData.id) throw new Error("Missing profile ID");
    const sessionValue = encryptSession({
      uid: String(userData.uid || userData.id || ""),
      name: String(userData.name || "知乎用户"),
      avatar: String(userData.avatar_url || ""),
      loggedInAt: Date.now(),
    });

    const response = NextResponse.redirect(new URL("/?auth=success", req.nextUrl.origin));
    response.cookies.delete("gv_zhihu_oauth_state");
    response.cookies.set(ZHIHU_SESSION_COOKIE, sessionValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL("/?auth_error=unexpected", req.nextUrl.origin));
  }
}
