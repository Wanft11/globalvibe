import { NextResponse } from "next/server";
import { ZHIHU_SESSION_COOKIE } from "@/lib/zhihu-auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ZHIHU_SESSION_COOKIE);
  return res;
}
