import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/server/push";

export const runtime = "nodejs";

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);

/**
 * The browser reports a crash here; it lands in `error_log`. Open to anyone,
 * because the worst crashes happen before sign-in - so everything is clipped
 * and the body size is capped.
 */
export async function POST(req: Request) {
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ ok: false }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 12_000) return NextResponse.json({ ok: false }, { status: 413 });
  let b: Record<string, unknown> = {};
  try {
    b = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const message = clip(b.message, 500);
  if (!message) return NextResponse.json({ ok: false }, { status: 400 });
  await admin.from("error_log").insert({
    source: "client",
    location: clip(b.where, 40),
    message,
    stack: clip(b.stack, 4000),
    path: clip(b.path, 300),
    user_agent: clip(b.userAgent, 300),
    extra: b.extra && typeof b.extra === "object" ? b.extra : null,
  });
  return NextResponse.json({ ok: true });
}
