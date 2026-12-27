import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { COOKIE, COOKIE_PATH, isCode, isSet, OPEN_FOR, pass, study, take } from "@/lib/server/private-case";

const answer = (body: object, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Takes a code. The right one returns the case study and a cookie that opens its slides. */
export async function POST(request: NextRequest) {
  if (!isSet()) return answer({ error: "unavailable" }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > 200) return answer({ error: "wrong" }, 400);
  const body = await request.json().catch(() => null);
  const code: unknown = body?.code;
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return answer({ error: "wrong" }, 400);

  // The last address is the one our own host saw; earlier ones can be made up.
  const visitor = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const turn = take(visitor);
  if (turn.wait) return answer({ error: "wait", wait: turn.wait }, 429);
  if (!(await isCode(code))) return answer({ error: "wrong", left: turn.left }, 401);
  turn.giveBack?.();

  const found = await study();
  if (!found) return answer({ error: "unavailable" }, 503);
  const response = answer(found, 200);
  response.cookies.set(COOKIE, pass(), {
    httpOnly: true,
    sameSite: "strict",
    // Always on the live site. Safari refuses such a cookie on plain http, even at localhost.
    secure: Boolean(process.env.VERCEL) || request.nextUrl.protocol === "https:",
    path: COOKIE_PATH,
    maxAge: OPEN_FOR,
  });
  return response;
}
