import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/server/push";
import { loadProfile } from "@/lib/server/profile";
import { logServerError } from "@/lib/server/errorLog";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A golfer's profile. Signed in only; stats only for themselves, friends and people they've played with. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Server isn't configured." }, { status: 500 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, error: "No one by that id." }, { status: 404 });

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const { data: userData } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const viewer = userData?.user ?? null;
  if (!viewer) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });

  try {
    const res = await loadProfile(admin, viewer.id, id);
    if (!res.ok) return NextResponse.json(res, { status: res.status });
    return NextResponse.json(res, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    await logServerError(admin, "profile", e, { subject: id });
    return NextResponse.json({ ok: false, error: "Couldn't load that profile - try again." }, { status: 500 });
  }
}
