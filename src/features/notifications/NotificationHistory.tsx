"use client";

// Everything you've been sent, newest first, with unread marked.
//
// Built in August as part of a notification centre, lost when the
// notification system was rebuilt in Bundle 1 - the server kept recording
// every notification, but nothing in the app showed them. A push you swiped
// away, or one held overnight for quiet hours, was simply gone. This is that
// history, on Profile above the on/off switches.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";

type Row = {
  id: string;
  category: string;
  title: string;
  body: string;
  url: string | null;
  createdAt: string;
  readAt: string | null;
  deliveredAt: string | null;
  holdUntil: string | null;
};

const ICON: Record<string, string> = {
  essential: "⛳",
  round_day: "📅",
  live_action: "🦅",
  my_card: "📝",
  awards: "🏆",
  clubhouse: "💬",
  organizer: "🔧",
};

/** How many to show before "Show more". */
const FIRST = 15;

export function NotificationHistory() {
  const { user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !user?.id) return;
    try {
      const { data } = await supabase
        .from("notifications")
        .select("id,category,title,body,url,created_at,read_at,delivered_at,hold_until")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100);
      setRows(
        ((data ?? []) as Record<string, unknown>[]).map((r) => ({
          id: r.id as string,
          category: r.category as string,
          title: r.title as string,
          body: r.body as string,
          url: (r.url as string) ?? null,
          createdAt: r.created_at as string,
          readAt: (r.read_at as string) ?? null,
          deliveredAt: (r.delivered_at as string) ?? null,
          holdUntil: (r.hold_until as string) ?? null,
        }))
      );
    } catch {
      /* offline - keep what is on screen */
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const unread = rows.filter((r) => !r.readAt).length;

  async function markRead(ids: string[]) {
    const supabase = getSupabaseClient();
    if (!supabase || ids.length === 0) return;
    const now = new Date().toISOString();
    setRows((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, readAt: r.readAt ?? now } : r)));
    await supabase.from("notifications").update({ read_at: now }).in("id", ids);
  }

  function open(row: Row) {
    void markRead([row.id]);
    if (row.url) router.push(row.url);
  }

  const shown = all ? rows : rows.slice(0, FIRST);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-black text-ink">
          Recent
          {unread > 0 ? (
            <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.5 text-[11px] text-ink">{unread} new</span>
          ) : null}
        </p>
        {unread > 0 ? (
          <button
            type="button"
            onClick={() => markRead(rows.filter((r) => !r.readAt).map((r) => r.id))}
            className="text-[12px] font-black text-fairway-900"
          >
            Mark all as read
          </button>
        ) : null}
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border-[1.5px] border-dashed border-sand-200 bg-white p-5 text-center">
          <p className="text-2xl">🔔</p>
          <p className="mt-1 font-black text-ink">Nothing yet</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] leading-5 text-slate-500">
            Tee times, big moments and Clubhouse activity will show up here.
          </p>
        </div>
      ) : (
        <>
          {shown.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => open(r)}
              className={`flex w-full items-start gap-3 rounded-2xl border-[1.5px] p-3 text-left ${
                r.readAt ? "border-sand-200 bg-white" : "border-fairway-900 bg-[#f3efe6]"
              }`}
            >
              <span className="text-xl leading-none">{ICON[r.category] ?? "🔔"}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-[13px] font-black text-ink">{r.title}</span>
                  {!r.readAt ? <span className="h-2 w-2 shrink-0 rounded-full bg-fairway-900" /> : null}
                </span>
                <span className="mt-0.5 block text-[13px] leading-5 text-slate-600">{r.body}</span>
                <span className="mt-1 block text-[11px] font-bold text-slate-400">
                  {new Date(r.createdAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}
                  {!r.deliveredAt && r.holdUntil ? " · held until quiet hours end" : ""}
                </span>
              </span>
            </button>
          ))}
          {!all && rows.length > FIRST ? (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="w-full rounded-xl border border-sand-200 bg-white py-2 text-[13px] font-black text-fairway-900"
            >
              Show {rows.length - FIRST} more
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
