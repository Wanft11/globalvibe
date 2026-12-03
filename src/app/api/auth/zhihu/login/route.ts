import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const clientId = process.env.ZHIHU_OAUTH_APP_ID;
  const redirectUri = process.env.ZHIHU_OAUTH_REDIRECT_URI || `${req.nextUrl.origin}/api/auth/zhihu/callback`;

  if (!clientId) {
    return NextResponse.json(
      { error: "Zhihu OAuth AppID is not configured." },
      { status: 503 }
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = new URL("https://oauth.zhihu.com/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "read_user");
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
