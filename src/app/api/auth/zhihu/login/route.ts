import crypto from "crypto";
import { NextResponse } from "next/server";

import { zhihuOAuthConfig } from "@/lib/zhihu-oauth-config";

export async function GET() {
  const config = zhihuOAuthConfig();

  if (!config) {
    return NextResponse.json(
      { error: "Zhihu account OAuth is unavailable. Register an app and configure its credentials, callback and profile endpoint." },
      { status: 503 }
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = new URL("https://openapi.zhihu.com/authorize");
  authUrl.searchParams.set("app_id", config.appId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set("gv_zhihu_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}
