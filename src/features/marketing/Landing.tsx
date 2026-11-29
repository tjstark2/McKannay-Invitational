import { MarketingNav, MarketingFooter } from "@/features/marketing/MarketingChrome";

// The front door for signed-out visitors. Every claim here is something the
// app actually does today - keep it that way when features change.

const GAMES: [string, string][] = [
  ["Singles", "1 v 1 match play or stroke play"],
  ["Best ball", "2 v 2, better net counts - with an optional partner rule"],
  ["Scramble", "Best shot, one ball per side, team handicap"],
  ["Alternate shot", "One ball per pair, taking turns"],
  ["Shamble", "Best drive, then everyone plays their own ball"],
  ["Nassau", "Front, back and overall - with automatic presses"],
  ["Stableford", "Points per hole, built for mixed abilities"],
  ["Skins", "Win the hole outright, ties carry over"],
  ["Individual net", "Everyone ranked on their own card"],
];

const AWARDS: [string, string, string][] = [
  ["🏖️", "Sandbagger", "Played way better than his handicap says"],
  ["🔥", "The Comeback", "Down 7 at the turn, won 2 up"],
  ["👠", "Cinderella", "Won big, receiving strokes"],
  ["📈", "Most Improved", "27 shots better than yesterday"],
  ["🥄", "Wooden Spoon", "Someone has to finish last"],
];

const FAQ: [string, string][] = [
  ["Does everyone need to download an app?", "No. It runs in the browser on any phone - send the join code and they're in. Add it to the home screen if you like."],
  ["How do handicaps work?", "Each player's course handicap comes from their index and the tees they play, then each game uses its official USGA share - 90% for best ball, 100% for singles and so on. In a match, strokes come off the best player in that match and land on the hardest holes. You can change any of it, and the app always shows what's set."],
  ["Who enters the scores?", "One phone per group taps in everyone's gross score, hole by hole. The app works out the nets, the matches and the points - and it keeps working with no signal."],
  ["What does it cost?", "Running a tournament is free: teams, rounds, handicaps, scores and standings. Pro is a one-off upgrade per tournament for live hole-by-hole scoring, every game format, awards, the Clubhouse and Trip Wrapped."],
  ["Can people at home follow along?", "Yes. Turn on the live link and anyone with it can watch the leaderboard - no account needed."],
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-center font-display text-sm font-extrabold uppercase tracking-[0.14em] text-accent-dark">{children}</p>;
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="inline-block rounded-full bg-fairway-900/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-fairway-900">{children}</span>;
}

export function Landing() {
  return (
    <div className="min-h-screen bg-[#f7f6f1] text-ink">
      <MarketingNav />

      {/* HERO */}
      <header className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 md:grid-cols-2 md:py-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-sand-100 bg-white px-3 py-1.5 text-xs font-extrabold tracking-wide text-green">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            FOR GOLF TRIPS &amp; GROUP OUTINGS
          </span>
          <h1 className="mt-4 font-display text-5xl font-black leading-[1.03] tracking-tight text-ink md:text-6xl">
            Your golf trip, run like a <span className="text-green">real tournament.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg text-slate-600">
            Two teams, real matches, handicaps done properly, and every score live on everyone&apos;s phone. Then awards that roast the
            sandbagger and crown the champions.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a href="/signup" className="rounded-2xl bg-accent px-6 py-3.5 font-display text-base font-extrabold text-ink shadow-sm">
              Start your tournament - free
            </a>
            <a href="/signin" className="font-display text-base font-extrabold text-fairway-900">
              Sign in →
            </a>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] font-bold text-slate-600">
            <li>✓ Official handicap allowances</li>
            <li>✓ Works on any phone, no app store</li>
            <li>✓ Set up in minutes</li>
          </ul>
        </div>

        <div className="relative flex justify-center">
          <div className="absolute top-8 h-80 w-80 rounded-full bg-accent/30 blur-2xl" />
          <img
            src="/brand/landing-hero.png"
            alt="The TourneyBirdie mascot beside a phone showing live tournament standings"
            className="relative w-full max-w-[480px] drop-shadow-2xl"
          />
        </div>
      </header>

      {/* PROOF */}
      <section className="bg-fairway-900 text-[#cfe6d8]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-8 text-center md:grid-cols-4">
          {[
            ["9", "Games and formats"],
            ["Live", "Hole by hole, on every phone"],
            ["USGA", "Handicap allowances built in"],
            ["0", "Spreadsheets"],
          ].map(([v, k]) => (
            <div key={k}>
              <div className="font-display text-3xl font-black text-accent">{v}</div>
              <div className="mt-1 text-sm">{k}</div>
            </div>
          ))}
        </div>
      </section>

      {/* HOW */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-20">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-2 text-center font-display text-4xl font-black tracking-tight text-ink">From group chat to first tee</h2>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {[
            ["1", "Build it in minutes", "Pick a template - Ryder Cup weekend, points race or just play - add your courses, and every round is filled in. Change anything."],
            ["2", "Send the code", "Everyone joins with a code, sets their handicap and picks a bird. Make teams yourself or run a captain's draft."],
            ["3", "Tee it up", "Matchups are built fairly by handicap. Scoring opens on its own before the first tee, and everyone sees how the round works before they hit a shot."],
          ].map(([n, t, d]) => (
            <div key={n} className="rounded-3xl border border-sand-100 bg-white p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent font-display text-xl font-black text-ink">{n}</div>
              <h3 className="mt-4 font-display text-xl font-black text-fairway-900">{t}</h3>
              <p className="mt-2 text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="border-y border-line bg-[#f3efe6]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <Eyebrow>Features</Eyebrow>
          <h2 className="mx-auto mt-2 max-w-2xl text-center font-display text-4xl font-black tracking-tight text-ink">
            Everything the trip needs, nothing it doesn&apos;t
          </h2>

          {/* spotlight 1 - the scorecard */}
          <div className="mt-16 grid items-center gap-10 md:grid-cols-2">
            <div>
              <Tag>The scorecard</Tag>
              <h3 className="mt-3 font-display text-3xl font-black tracking-tight text-ink">Tap a number. The app does the math.</h3>
              <p className="mt-3 text-lg text-slate-600">
                One phone per group enters gross scores. Dots show exactly where each player gets a stroke, the match updates as you go,
                and the card moves on to the next hole by itself. No signal on the back nine? It saves and syncs later.
              </p>
            </div>
            <div className="rounded-[22px] border border-line bg-white p-5 shadow-xl">
              <div className="rounded-xl bg-[#f3efe6] px-3 py-2">
                <p className="text-[13px] font-black text-ink">
                  Jack M. 2 up <span className="font-bold text-slate-500">· thru 11</span>
                </p>
              </div>
              <div className="mt-3 text-center">
                <p className="font-anton text-3xl tracking-tight text-ink">Hole 12</p>
                <p className="text-[13px] font-bold text-slate-500">Par 4 · Course Hcp #6</p>
              </div>
              {[
                { n: "Jack M.", ring: "#e5484d", dots: 0, pick: 4 },
                { n: "Ravi S.", ring: "#3b82f6", dots: 1, pick: 5 },
              ].map((p) => (
                <div key={p.n} className="mt-2 rounded-xl bg-[#f7f6f1] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-7 w-7 rounded-full bg-white" style={{ boxShadow: `0 0 0 2px ${p.ring}` }} />
                    <span className="flex-1 text-[14px] font-black text-ink">
                      {p.n}
                      {p.dots ? <span className="ml-1 text-[12px] font-bold text-accent-dark">● 1 stroke here</span> : null}
                    </span>
                    <span className="text-[12px] font-bold text-slate-500">net {p.pick - p.dots}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
                    {[3, 4, 5, 6, 7].map((v, i) => (
                      <span
                        key={v}
                        className={`flex flex-col items-center rounded-lg border-[1.5px] py-1.5 ${v === p.pick ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink"}`}
                      >
                        <span className="text-[16px] font-black leading-none">{v}</span>
                        <span className="mt-0.5 text-[8px] font-black uppercase leading-none">{["Birdie", "Par", "Bogey", "Double", "Triple"][i]}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* spotlight 2 - team standings */}
          <div className="mt-16 grid items-center gap-10 md:grid-cols-2">
            <div className="rounded-[22px] border border-line bg-white p-6 shadow-xl md:order-1">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
                <div>
                  <img src="/brand/team-red.png" alt="" className="mx-auto h-16 w-16 object-contain" />
                  <p className="mt-1 text-sm font-extrabold text-team-north">North</p>
                  <p className="font-anton text-5xl text-team-north">8</p>
                </div>
                <div className="font-anton text-xl text-slate-400">VS</div>
                <div>
                  <img src="/brand/team-blue.png" alt="" className="mx-auto h-16 w-16 object-contain" />
                  <p className="mt-1 text-sm font-extrabold text-team-south">South</p>
                  <p className="font-anton text-5xl text-team-south">4</p>
                </div>
              </div>
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-sand-100">
                <span className="bg-team-north" style={{ width: "44%" }} />
                <span className="bg-team-south" style={{ width: "22%" }} />
              </div>
              <p className="mt-3 text-center text-xs font-bold text-slate-500">North needs 1.5 to win · 6 points still in play</p>
            </div>
            <div className="md:order-2">
              <Tag>Teams and points</Tag>
              <h3 className="mt-3 font-display text-3xl font-black tracking-tight text-ink">Every match moves the scoreboard</h3>
              <p className="mt-3 text-lg text-slate-600">
                The app adds up the points in play, sets the number to win, and shows the race live - so on the last day everyone knows
                exactly what they need.
              </p>
            </div>
          </div>

          {/* games */}
          <div className="mt-20">
            <h3 className="text-center font-display text-3xl font-black tracking-tight text-ink">Play the games you actually play</h3>
            <p className="mx-auto mt-2 max-w-2xl text-center text-slate-600">
              Mix them in one round - a different game per tee time - and add bonus skins or Stableford across the whole field.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {GAMES.map(([t, d]) => (
                <div key={t} className="rounded-2xl border border-line bg-white px-5 py-4">
                  <p className="font-display text-lg font-black text-fairway-900">{t}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{d}</p>
                </div>
              ))}
            </div>
          </div>

          {/* handicaps */}
          <div className="mt-20 grid items-center gap-10 md:grid-cols-2">
            <div>
              <Tag>Handicaps, done properly</Tag>
              <h3 className="mt-3 font-display text-3xl font-black tracking-tight text-ink">No more arguing about strokes</h3>
              <ul className="mt-4 space-y-2 text-[15px] leading-6 text-slate-700">
                <li>• Course handicaps from each player&apos;s index and the tees they play.</li>
                <li>• Each game uses its official USGA share - and you can set your own.</li>
                <li>• Strokes come off the best player in each match, on the hardest holes.</li>
                <li>• Handicaps lock at tee-off, so nobody&apos;s strokes move mid-round.</li>
                <li>• Every player gets a &quot;How it works&quot; card with their match and their strokes.</li>
              </ul>
            </div>
            <div className="rounded-[22px] border border-line bg-white p-5 shadow-xl">
              <p className="text-xs font-black uppercase tracking-wide text-slate-500">How it works</p>
              <p className="mt-1 font-anton text-2xl tracking-tight text-ink">Day 1: Best ball, match play</p>
              <p className="mt-2 text-[14px] leading-6 text-slate-700">
                You and your partner each play your own ball. On each hole your better net counts. Handicaps at 90% (official). 1 point per
                match.
              </p>
              <div className="mt-3 rounded-2xl bg-[#f7f6f1] p-3 text-[13px] leading-5 text-slate-700">
                <p className="text-xs font-black uppercase tracking-wide text-slate-500">Strokes</p>
                <p className="mt-1">You play off scratch here - no strokes.</p>
                <p>Ravi S. gets 4: holes 2, 6, 9, 17.</p>
              </div>
            </div>
          </div>

          {/* awards */}
          <div className="mt-20 rounded-[24px] border border-line bg-white p-7 shadow-sm">
            <h3 className="text-center font-display text-3xl font-black tracking-tight text-ink">Awards after every round</h3>
            <p className="mx-auto mt-2 max-w-xl text-center text-slate-600">
              The scores hand out the roasts, the group votes on the rest, and they&apos;re revealed one at a time when the round closes.
            </p>
            <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {AWARDS.map(([icon, label, line]) => (
                <div key={label} className="flex flex-col items-center rounded-2xl bg-[#f7f6f1] p-4 text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-3xl shadow-sm" aria-hidden="true">
                    {icon}
                  </span>
                  <p className="mt-2 text-sm font-black text-fairway-900">{label}</p>
                  <p className="mt-0.5 text-[12px] text-slate-500">{line}</p>
                </div>
              ))}
            </div>
          </div>

          {/* everything else */}
          <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["The Clubhouse", "A live feed of every birdie and blow-up, plus group chat and photos from the round."],
              ["Profiles and rivalries", "Your record, scoring, awards and head to head against everyone you've played - across every trip."],
              ["Live link for home", "Send one link and anyone can follow the leaderboard - no account needed."],
              ["Fun matchup draws", "Slot machine, hat draw, spinning wheel or a captain's draft - or let the app balance it by handicap."],
              ["Trip Wrapped", "A full-screen finish for the winners, then a shareable recap of the whole trip."],
              ["Runs itself on the day", "Tee times go out the night before, scoring opens and closes on its own, points post automatically."],
            ].map(([t, b]) => (
              <div key={t} className="rounded-2xl border border-line bg-white p-6">
                <div className="flex items-center gap-2">
                  <span className="h-4 w-1.5 rounded-[3px] bg-mint" />
                  <h4 className="font-display text-lg font-black text-fairway-900">{t}</h4>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FREE / PRO */}
      <section id="pricing" className="mx-auto max-w-6xl px-5 py-20">
        <Eyebrow>Free and Pro</Eyebrow>
        <h2 className="mt-2 text-center font-display text-4xl font-black tracking-tight text-ink">Start free. Go Pro when the trip&apos;s on.</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl border border-sand-200 bg-white p-7">
            <p className="font-display text-2xl font-black text-ink">Free</p>
            <p className="mt-1 text-sm text-slate-500">Everything to run the competition</p>
            <ul className="mt-4 space-y-2 text-[15px] text-slate-700">
              <li>✓ Teams, rounds, courses and tee times</li>
              <li>✓ Handicaps with official allowances</li>
              <li>✓ Score totals, matches and live standings</li>
              <li>✓ Join codes, profiles and friends</li>
            </ul>
          </div>
          <div className="rounded-3xl bg-gradient-to-br from-fairway-900 to-green p-7 text-white">
            <p className="font-display text-2xl font-black">Pro ✨</p>
            <p className="mt-1 text-sm text-white/80">One upgrade per tournament - everyone in it gets Pro</p>
            <ul className="mt-4 space-y-2 text-[15px]">
              <li>✓ Live hole-by-hole scoring that works offline</li>
              <li>✓ Every game: match play, Nassau, Stableford, skins and more</li>
              <li>✓ Awards, voting and the big reveal</li>
              <li>✓ The Clubhouse, Trip Wrapped and custom backgrounds</li>
            </ul>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 pb-8">
        <h2 className="text-center font-display text-3xl font-black tracking-tight text-ink">Questions</h2>
        <div className="mt-6 space-y-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-sand-200 bg-white px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between font-display text-base font-black text-fairway-900">
                {q}
                <span className="ml-3 text-slate-300 transition group-open:rotate-90">›</span>
              </summary>
              <p className="mt-2 text-[15px] leading-6 text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="rounded-[28px] bg-gradient-to-br from-fairway-900 to-green p-10 text-center text-white md:p-14">
          <h2 className="font-display text-4xl font-black tracking-tight">Ready for the first tee?</h2>
          <p className="mt-3 text-lg opacity-90">Set it up tonight. Your group will be playing for points by the weekend.</p>
          <a href="/signup" className="mt-7 inline-block rounded-2xl bg-accent px-7 py-4 font-display text-base font-extrabold text-ink">
            Start your tournament - free
          </a>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}
