import type { Metadata } from "next";
import { getAdminClient } from "@/lib/server/push";
import { loadWatchBoard } from "@/lib/server/watch";
import { AutoRefresh } from "./AutoRefresh";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const admin = getAdminClient();
  // Only the name - and only while the link is switched on.
  const { data } = admin && /^[a-z0-9]{12,64}$/i.test(token)
    ? await admin.from("trips").select("name,location").eq("watch_token", token).maybeSingle()
    : { data: null };
  const t = data as { name?: string; location?: string } | null;
  const title = t?.name ? `${t.name} - live leaderboard` : "Live leaderboard - TourneyBirdie";
  const description = t?.name ? `Follow ${t.name}${t.location ? ` in ${t.location}` : ""} live: team score, every match and the leaderboard.` : "Follow along live.";
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [{ url: "/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}

const toPar = (n: number) => (n === 0 ? "E" : n > 0 ? `+${n}` : `${n}`);
// Same as the app: 2.67, not 2.7 (a shared net point is a third).
const pts = (n: number) => (Number.isInteger(n) ? `${n}` : `${Math.round(n * 100) / 100}`);
const TEAM = { A: "#e5484d", B: "#3b82f6" } as const;

/**
 * The live board for people following along from home. Opt-in: an organizer
 * switches the link on in Manage, and switching it off kills the link.
 */
export default async function WatchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = getAdminClient();
  const board = admin ? await loadWatchBoard(admin, token) : null;

  if (!board) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-6 text-center">
        <img src="/brand/clubhouse.png" alt="" className="h-20 w-auto" />
        <h1 className="text-xl font-black text-ink">This link isn&apos;t live</h1>
        <p className="max-w-xs text-sm font-semibold text-slate-500">
          The organizer may have switched it off. Ask them for a fresh one.
        </p>
      </main>
    );
  }

  const { banked, teams, round } = board;
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[#f6f3ec] px-4 pb-16 pt-6">
      <AutoRefresh seconds={30} />
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Live from the course</p>
      <h1 className="mt-1 font-anton text-3xl tracking-tight text-ink">{board.tripName}</h1>

      <section className="mt-4 grid grid-cols-2 gap-2">
        {(["A", "B"] as const).map((code) => (
          <div key={code} className="rounded-2xl bg-white p-4 text-center shadow-sm" style={{ borderTop: `4px solid ${TEAM[code]}` }}>
            <p className="truncate text-sm font-black text-slate-600">{teams[code]}</p>
            <p className="mt-1 font-anton text-4xl text-ink">{pts(code === "A" ? banked.a : banked.b)}</p>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">points banked</p>
          </div>
        ))}
      </section>

      {round ? (
        <section className="mt-5 space-y-2">
          <div className="flex items-center gap-2">
            {round.live ? (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-2 w-2 animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            ) : null}
            <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">
              {round.title} · {round.live ? "in progress" : "final"}
            </h2>
          </div>

          {round.matches.length > 0 ? (
            <div className="space-y-1.5">
              {round.matches.map((m, i) => (
                <div key={i} className="rounded-xl bg-white px-3 py-2.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2 text-[13px] font-black">
                    <span className="min-w-0 flex-1 truncate" style={{ color: TEAM.A }}>{m.a}</span>
                    <span className="shrink-0 text-slate-400">vs</span>
                    <span className="min-w-0 flex-1 truncate text-right" style={{ color: TEAM.B }}>{m.b}</span>
                  </div>
                  <p className="mt-0.5 text-center text-[12px] font-bold text-slate-500">
                    {m.headline}
                    {m.thru > 0 ? ` · thru ${m.thru}` : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {round.rows.length > 0 ? (
            <div className="space-y-1.5">
              {round.matches.length > 0 ? (
                <p className="pt-2 text-xs font-black uppercase tracking-wide text-slate-500">Net to par</p>
              ) : null}
              {round.rows.map((r, i) => (
                <div
                  key={i}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 shadow-sm ${
                    round.netScore && r.share > 0 ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-white"
                  }`}
                >
                  <span className="w-6 text-[13px] font-black text-slate-400">
                    {(() => {
                      // Level on net to par shares the place ("T1"), unless it's an
                      // individual net round, where the countback has split them.
                      if (round.netScore) return i + 1;
                      const first = round.rows.findIndex((x) => x.netToPar === r.netToPar);
                      const tied = round.rows.filter((x) => x.netToPar === r.netToPar).length > 1;
                      return `${tied ? "T" : ""}${first + 1}`;
                    })()}
                  </span>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.team ? TEAM[r.team] : "#cbd5e1" }} />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-black text-ink">{r.name}</span>
                  <span className="text-[12px] font-bold text-slate-400">{r.complete ? "F" : `thru ${r.thru}`}</span>
                  <span className="w-10 text-right text-[14px] font-black text-ink">{toPar(r.netToPar)}</span>
                </div>
              ))}
            </div>
          ) : round.matches.length === 0 ? (
            <p className="text-[13px] font-semibold text-slate-500">No scores yet - check back once they tee off.</p>
          ) : null}
        </section>
      ) : (
        <p className="mt-5 text-[13px] font-semibold text-slate-500">No round under way yet.</p>
      )}

      <p className="mt-8 text-center text-[11px] font-semibold text-slate-400">
        Updates every 30 seconds · Powered by TourneyBirdie
      </p>
    </main>
  );
}
