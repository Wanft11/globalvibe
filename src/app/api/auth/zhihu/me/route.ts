import { NextRequest, NextResponse } from "next/server";
import { getZhihuSessionFromRequest } from "@/lib/zhihu-auth";

export async function GET(req: NextRequest) {
  const session = getZhihuSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null });
  }
  return NextResponse.json({ authenticated: true, user: session });
}
