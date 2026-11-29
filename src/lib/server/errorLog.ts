// Server-side crash reports, into the same `error_log` table the browser uses.
import type { SupabaseClient } from "@supabase/supabase-js";

export async function logServerError(
  admin: SupabaseClient | null,
  where: string,
  err: unknown,
  extra?: Record<string, unknown>
): Promise<void> {
  if (!admin) return;
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    await admin.from("error_log").insert({
      source: "server",
      location: where.slice(0, 40),
      message: e.message.slice(0, 500),
      stack: (e.stack ?? "").slice(0, 4000),
      extra: extra ?? null,
    });
  } catch {
    // Never let logging take the request down.
  }
}
