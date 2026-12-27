import type { NextRequest } from "next/server";
import { COOKIE, mayRead, open } from "@/lib/server/private-case";

/** A slide of the private case study. Without the cookie it does not exist. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const allowed = /^\d{1,2}-(1440|2880)$/.test(file) && mayRead(request.cookies.get(COOKIE)?.value);
  const slide = allowed ? await open(`${file}.webp`) : null;
  if (!slide) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(slide), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
