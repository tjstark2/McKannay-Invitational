"use client";

// A golfer's career, laid out for a phone: the headline numbers, how they
// score, who they play best with and against, their awards shelf, and every
// tournament they've played.

import Link from "next/link";
import type { PersonLine, ProfileStats, TripLine } from "@/features/profile/stats";
import { fmtPts } from "@/lib/format";

const fmtToPar = (n: number) => (n === 0 ? "E" : n > 0 ? `+${n}` : `${n}`);
const rec = (r: { w: number; l: number; h: number }) => `${r.w}-${r.l}-${r.h}`;

function Tile({ label, value, sub, tone = "ink" }: { label: string; value: string; sub?: string; tone?: "ink" | "gold" | "green" }) {
  return (
    <div className="rounded-2xl border border-sand-200 bg-white px-3 py-2.5">
      <p className="text-[10.5px] font-black uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-0.5 font-anton text-[26px] leading-none tracking-tight ${tone === "gold" ? "text-amber-600" : tone === "green" ? "text-fairway-900" : "text-ink"}`}>{value}</p>
      {sub ? <p className="mt-1 text-[11px] font-bold text-slate-500">{sub}</p> : null}
    </div>
  );
}

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-sand-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Where every hole went, as one bar: eagles to doubles. */
function ScoreMix({ s }: { s: ProfileStats["scoring"] }) {
  const parts = [
    { key: "Eagles+", n: s.eagles, cls: "bg-amber-400" },
    { key: "Birdies", n: s.birdies, cls: "bg-emerald-500" },
    { key: "Pars", n: s.pars, cls: "bg-fairway-900" },
    { key: "Bogeys", n: s.bogeys, cls: "bg-slate-300" },
    { key: "Doubles+", n: s.doublesPlus, cls: "bg-team-north/70" },
  ];
  const total = parts.reduce((n, p) => n + p.n, 0);
  if (total === 0) return null;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-sand-100" role="img" aria-label="Where every hole went">
        {parts.map((p) => (p.n ? <span key={p.key} className={p.cls} style={{ width: `${(p.n / total) * 100}%` }} /> : null))}
      </div>
      <div className="mt-2 grid grid-cols-5 gap-1 text-center">
        {parts.map((p) => (
          <div key={p.key}>
            <p className="text-[15px] font-black text-ink">{p.n}</p>
            <p className="text-[10px] font-bold uppercase text-slate-400">{p.key}</p>
            <p className="text-[10px] font-semibold text-slate-400">{Math.round((p.n / total) * 100)}%</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PersonCard({ label, p, line, emoji }: { label: string; p: PersonLine | null; line: (p: PersonLine) => string; emoji: string }) {
  if (!p) return null;
  return (
    <Link href={`/u/${p.accountId}`} className="flex items-center gap-3 rounded-2xl bg-[#f7f6f1] px-3 py-2.5">
      <span className="text-2xl" aria-hidden="true">{emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-black uppercase tracking-wide text-slate-500">{label}</span>
        <span className="block truncate text-[14px] font-black text-ink">{p.name}</span>
        <span className="block text-[12px] font-semibold text-slate-500">{line(p)}</span>
      </span>
      <span className="font-black text-slate-300">›</span>
    </Link>
  );
}

const OUTCOME: Record<TripLine["outcome"], { text: string; cls: string }> = {
  won: { text: "🏆 Won", cls: "bg-amber-100 text-amber-900" },
  lost: { text: "Lost", cls: "bg-slate-100 text-slate-600" },
  tied: { text: "Tied", cls: "bg-sky-100 text-sky-900" },
  in_progress: { text: "In progress", cls: "bg-emerald-100 text-emerald-900" },
  finished: { text: "Finished", cls: "bg-slate-100 text-slate-600" },
  upcoming: { text: "Coming up", cls: "bg-sky-50 text-sky-800" },
};

export function ProfileStatsView({
  stats,
  self,
  viewerId,
  subjectName,
}: {
  stats: ProfileStats;
  /** Looking at your own profile. */
  self: boolean;
  viewerId: string;
  subjectName: string;
}) {
  const s = stats.summary;
  const sc = stats.scoring;
  const first = subjectName.split(" ")[0] || subjectName;
  const vsYou = self ? null : stats.h2h.find((x) => x.accountId === viewerId) ?? null;

  if (s.trips === 0) {
    return (
      <Card title={self ? "Your golf" : "Their golf"}>
        <p className="text-[14px] leading-6 text-slate-600">
          {self ? "No tournaments yet. Play your first and your record, scoring and awards build up here." : `${first} hasn't played a tournament yet.`}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {vsYou ? (
        <section className="rounded-3xl bg-gradient-to-br from-fairway-900 to-fairway-700 p-4 text-white">
          <p className="text-xs font-black uppercase tracking-wide text-mint">You v {first}</p>
          <p className="mt-1 font-anton text-4xl tracking-tight">{rec({ w: vsYou.l, l: vsYou.w, h: vsYou.h })}</p>
          <p className="text-[13px] font-semibold text-white/80">
            {vsYou.meetings} match{vsYou.meetings === 1 ? "" : "es"} against each other ·{" "}
            {vsYou.l > vsYou.w ? "you lead" : vsYou.w > vsYou.l ? `${first} leads` : "dead level"}
          </p>
        </section>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <Tile label="Record" value={rec(s.record)} sub="W-L-H" />
        <Tile label="Win %" value={s.winPct == null ? "-" : `${s.winPct}%`} sub={`${s.record.w + s.record.l + s.record.h} matches`} tone="green" />
        <Tile label="Points" value={String(s.points)} sub="for the team" />
        <Tile label="Trips" value={String(s.trips)} />
        <Tile label="Trophies" value={String(s.trophies)} tone="gold" />
        <Tile label="Rounds" value={String(s.rounds)} sub={`${s.holes} holes`} />
      </div>

      <Card title="Scoring">
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Average" value={sc.average18 == null ? "-" : String(sc.average18)} sub="per 18" />
          <Tile label="Best round" value={sc.best18 == null ? "-" : String(sc.best18)} tone="green" />
          <Tile label="Best net" value={sc.bestNetToPar == null ? "-" : fmtToPar(sc.bestNetToPar)} />
        </div>
        <div className="mt-3">
          <ScoreMix s={sc} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ["Par 3s", sc.par3],
            ["Par 4s", sc.par4],
            ["Par 5s", sc.par5],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-[#f7f6f1] py-2">
              <p className="text-[15px] font-black text-ink">{v == null ? "-" : String(v)}</p>
              <p className="text-[10px] font-bold uppercase text-slate-400">{k} avg</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sc.birdiesPer18 != null ? <Chip>🐦 {sc.birdiesPer18} birdies per 18</Chip> : null}
          {sc.parOrBetter != null ? <Chip>✅ {Math.round(sc.parOrBetter * 100)}% par or better</Chip> : null}
          {sc.aces > 0 ? <Chip>🎯 {sc.aces} hole{sc.aces === 1 ? "" : "s"}-in-one</Chip> : null}
          {sc.skins > 0 ? <Chip>💰 {sc.skins} skin{sc.skins === 1 ? "" : "s"}</Chip> : null}
          <Chip>⛄ {sc.snowmen} snowm{sc.snowmen === 1 ? "an" : "en"}</Chip>
        </div>
      </Card>

      {stats.bestPartner || stats.nemesis || stats.favoriteVictim ? (
        <Card title="Partners and rivals">
          <div className="space-y-2">
            <PersonCard label="Best partner" emoji="🤝" p={stats.bestPartner} line={(p) => `${p.meetings} match${p.meetings === 1 ? "" : "es"} together · ${rec(p)}`} />
            <PersonCard label="Has their number" emoji="😤" p={stats.nemesis} line={(p) => `${rec(p)} against them`} />
            <PersonCard label="Favorite opponent" emoji="😎" p={stats.favoriteVictim} line={(p) => `${rec(p)} against them`} />
          </div>
        </Card>
      ) : null}

      {stats.h2h.length > 0 ? (
        <Card title="Head to head">
          <div className="divide-y divide-sand-100">
            {stats.h2h.slice(0, 8).map((p) => (
              <Link key={p.accountId} href={`/u/${p.accountId}`} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate text-[14px] font-black text-ink">{p.name}</span>
                <span className="text-[12px] font-bold text-slate-400">{p.meetings} played</span>
                <span className={`w-16 text-right text-[14px] font-black ${p.w > p.l ? "text-emerald-700" : p.l > p.w ? "text-team-north" : "text-ink"}`}>{rec(p)}</span>
              </Link>
            ))}
          </div>
        </Card>
      ) : null}

      {stats.awards.length > 0 ? (
        <Card title="Awards shelf" right={<span className="text-[12px] font-black text-amber-700">{stats.awards.reduce((n, a) => n + a.count, 0)} won</span>}>
          <div className="flex flex-wrap gap-1.5">
            {stats.awards.map((a) => (
              <span key={a.title} className="rounded-full bg-amber-50 px-3 py-1.5 text-[12.5px] font-black text-amber-900 ring-1 ring-amber-200">
                {a.title}
                {a.count > 1 ? <span className="ml-1 text-amber-600">x{a.count}</span> : null}
              </span>
            ))}
          </div>
        </Card>
      ) : null}

      <Card title="Tournaments">
        <div className="space-y-2">
          {stats.trips.map((t) => (
            <div key={t.tripId} className="rounded-2xl bg-[#f7f6f1] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-black text-ink">{t.name}</p>
                  <p className="truncate text-[12px] font-semibold text-slate-500">{[t.dates, t.location].filter(Boolean).join(" · ")}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${OUTCOME[t.outcome].cls}`}>{OUTCOME[t.outcome].text}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-bold text-slate-600">
                {t.teamName ? <span className={t.team === "A" ? "text-team-north" : "text-team-south"}>{t.teamName}</span> : null}
                {t.score ? <span>Final {t.score}</span> : null}
                <span>Record {rec(t.record)}</span>
                <span>{fmtPts(t.points)} pts</span>
                {t.bestGross != null ? <span>Best {t.bestGross}</span> : null}
                {t.awards > 0 ? <span>🏅 {t.awards}</span> : null}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {stats.recent.length > 0 ? (
        <Card title="Recent rounds">
          <div className="divide-y divide-sand-100">
            {stats.recent.map((r) => (
              <div key={r.roundId} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-black text-ink">{r.courseName || r.title}</span>
                  <span className="block truncate text-[11.5px] font-semibold text-slate-500">
                    {[r.tripName, r.title, r.holes === 9 ? "9 holes" : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[16px] font-black text-ink">{r.gross}</span>
                  <span className="block text-[11px] font-bold text-slate-400">
                    {Number.isNaN(r.toPar) ? "" : fmtToPar(r.toPar)}
                    {r.netToPar != null ? ` · net ${fmtToPar(r.netToPar)}` : ""}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-[#f3efe6] px-2.5 py-1 text-[12px] font-black text-slate-700">{children}</span>;
}
