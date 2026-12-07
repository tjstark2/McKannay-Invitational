import { MarketingNav, MarketingFooter } from "@/features/marketing/MarketingChrome";
import { HeroBoard } from "@/features/marketing/landing/HeroBoard";
import { TripStory } from "@/features/marketing/landing/TripStory";
import { ScorecardDemo } from "@/features/marketing/landing/ScorecardDemo";
import { GamePicker } from "@/features/marketing/landing/GamePicker";
import { StrokeMap } from "@/features/marketing/landing/StrokeMap";
import { AwardReveal } from "@/features/marketing/landing/AwardReveal";

// The front door for signed-out visitors. Every claim here is something the
// app actually does today - keep it that way when features change.
//
// Design: the hero is a live Ryder Cup style board on a mown-fairway green -
// that board is the one loud thing. Everything after it is quiet and
// interactive: a weekend told in timestamps, then demos people can play with.

// Mown stripes - the texture of a fairway, used on the dark sections.
const FAIRWAY = {
  backgroundImage:
    "repeating-linear-gradient(100deg, rgba(255,255,255,0.035) 0 90px, rgba(0,0,0,0) 90px 180px), radial-gradient(1200px 500px at 80% -10%, rgba(52,211,153,0.16), rgba(0,0,0,0) 60%)",
};

const AWARDS: [string, string][] = [
  ["💰", "Sandbagger"],
  ["🏅", "Medalist"],
  ["🚂", "Par Train"],
  ["🚨", "Bogey Express"],
  ["🎁", "Free Square"],
  ["⛄", "Santa's Helper"],
  ["👠", "Cinderella"],
  ["🔥", "The Comeback"],
  ["📈", "Most Improved"],
  ["🥄", "Wooden Spoon"],
  ["🍺", "First Beer"],
  ["🐢", "The Sundial"],
];

const MORE: [string, string][] = [
  ["The Clubhouse", "A live feed of every birdie and blow-up, plus group chat and photos from the round."],
  ["A live link for home", "Send one link and anyone can follow the leaderboard - no account needed."],
  ["Matchup draws", "Slot machine, hat draw, spinning wheel or a captain's draft - or let the app balance it by handicap."],
  ["Profiles and rivalries", "Your record, scoring, awards and head to head against everyone you've played, across every trip."],
  ["Runs itself on the day", "Tee times go out the night before, scoring opens and closes on its own, points post automatically."],
  ["No signal, no problem", "Scores save on the phone and sync when you're back in range."],
];

const FAQ: [string, string][] = [
  ["Does everyone need to download an app?", "No. It runs in the browser on any phone - send the join code and they're in. Add it to the home screen if you like."],
  ["How do handicaps work?", "Each player's course handicap comes from their index and the tees they play, then each game uses its official USGA share - 90% for best ball, 100% for singles and so on. In a match, strokes come off the best player in that match and land on the hardest holes. You can change any of it, and the app always shows what's set."],
  ["Who enters the scores?", "One phone per group taps in everyone's gross score, hole by hole. The app works out the nets, the matches and the points - and it keeps working with no signal."],
  ["What does it cost?", "Running a tournament is free: teams, rounds, handicaps, scores and standings. Pro is a one-off upgrade per tournament for live hole-by-hole scoring, every game format, awards, the Clubhouse and Trip Wrapped."],
  ["Can people at home follow along?", "Yes. Turn on the live link and anyone with it can watch the leaderboard - no account needed."],
];

function H2({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`font-anton text-[2.6rem] leading-[1.02] sm:text-6xl ${className}`}>{children}</h2>;
}

export function Landing() {
  return (
    <div className="min-h-screen bg-[#f7f6f1] text-ink">
      <MarketingNav />

      {/* HERO - the board */}
      <header className="relative bg-fairway-900 text-white" style={FAIRWAY}>
        <div className="mx-auto max-w-6xl px-5 pt-10 md:pt-12">
          <div className="grid items-end gap-8 md:grid-cols-[1.15fr_0.85fr]">
            <div className="pb-2 md:pb-10">
              <p className="font-display text-[15px] font-extrabold text-mint-soft">For golf trips and group outings</p>
              <h1 className="mt-3 font-anton text-[3.4rem] leading-[0.98] sm:text-7xl lg:text-[4.9rem]">
                Your golf trip, run like a real tournament.
              </h1>
              <p className="mt-5 max-w-lg text-lg leading-8 text-white/80">
                Two teams, real matches, handicaps done properly and every score live on everyone&apos;s phone. Then awards that roast the
                sandbagger and crown the champions.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
                <a
                  href="/signup"
                  className="rounded-2xl bg-accent px-7 py-4 font-display text-base font-extrabold text-ink shadow-[0_10px_30px_rgba(194,162,78,.35)] transition hover:brightness-105"
                >
                  Start your tournament - free
                </a>
                <a href="/signin" className="font-display text-base font-extrabold text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
                  Sign in
                </a>
              </div>
              <p className="mt-4 text-[13px] font-bold text-white/60">Runs on any phone, no app store. Set up in one evening.</p>
            </div>
            <div className="relative mx-auto w-full max-w-[400px] md:max-w-none">
              <div className="absolute inset-x-6 bottom-6 top-10 rounded-full bg-accent/25 blur-3xl" aria-hidden="true" />
              <img
                src="/brand/landing-hero.png"
                alt="The TourneyBirdie mascot beside a phone showing live tournament standings"
                className="relative w-full drop-shadow-[0_30px_40px_rgba(0,0,0,.45)] md:ml-auto md:max-h-[420px] md:w-auto"
              />
            </div>
          </div>

          <div className="relative z-10 -mb-28 mt-4 md:-mb-36">
            <HeroBoard />
          </div>
        </div>
      </header>

      {/* THURSDAY NIGHT - setup */}
      <section id="how" className="mx-auto max-w-6xl px-5 pb-8 pt-40 md:pt-52">
        <div className="grid gap-10 md:grid-cols-[0.9fr_1.1fr] md:items-end">
          <div>
            <p className="font-display text-sm font-extrabold text-accent-dark">Thursday, 9:14 PM</p>
            <H2 className="mt-2 text-ink">Set it up from the couch</H2>
          </div>
          <p className="max-w-xl text-lg leading-8 text-slate-600 md:pb-2">
            Pick a template - Ryder Cup weekend, points race or just play - add your courses and every round is filled in. Then send one code
            to the group chat.
          </p>
        </div>
        <ol className="mt-12 grid gap-px overflow-hidden rounded-[22px] bg-line md:grid-cols-3">
          {[
            ["Build it", "Courses, tees, rounds and tee times from a template. Change anything."],
            ["Send the code", "Everyone joins, sets their handicap and picks a bird. Make teams yourself or run a captain's draft."],
            ["Tee it up", "Matchups are balanced by handicap and scoring opens on its own before the first tee."],
          ].map(([t, d], i) => (
            <li key={t} className="bg-white p-7">
              <span className="font-anton text-5xl leading-none text-fairway-900/15">{i + 1}</span>
              <h3 className="mt-3 font-display text-xl font-black text-fairway-900">{t}</h3>
              <p className="mt-1.5 text-[15px] leading-6 text-slate-600">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* THE WEEKEND - scroll story */}
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <TripStory />
      </section>

      {/* TRY IT */}
      <section id="features" className="bg-fairway-900 text-white" style={FAIRWAY}>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 md:grid-cols-[1fr_420px] md:py-28">
          <div>
            <H2>Go on, play the back nine</H2>
            <p className="mt-5 max-w-lg text-lg leading-8 text-white/80">
              You&apos;re 1 up through 11. Tap a gross score for each player - the dot shows where Max gets his stroke, the nets work themselves
              out and the match moves. That&apos;s the whole job on the course.
            </p>
            <ul className="mt-6 space-y-2 text-[15px] font-semibold text-white/75">
              <li>One phone per group enters everyone&apos;s scores.</li>
              <li>The card moves to the next hole by itself.</li>
              <li>No signal on the back nine? It saves and syncs later.</li>
            </ul>
          </div>
          <div className="text-ink">
            <ScorecardDemo />
          </div>
        </div>
      </section>

      {/* GAMES */}
      <section className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <div className="grid gap-6 md:grid-cols-[0.9fr_1.1fr] md:items-end">
          <H2 className="text-ink">Nine games. The app keeps score of all of them.</H2>
          <p className="max-w-xl text-lg leading-8 text-slate-600 md:pb-2">
            Mix them in one round - a different game per tee time - and add bonus skins or Stableford across the whole field. Pick one to see
            a hole scored.
          </p>
        </div>
        <div className="mt-12">
          <GamePicker />
        </div>
      </section>

      {/* STROKES */}
      <section className="border-y border-line bg-white/60">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 md:grid-cols-[0.8fr_1.2fr] md:py-28">
          <div>
            <H2 className="text-ink">No more arguing about strokes</H2>
            <p className="mt-5 text-lg leading-8 text-slate-600">
              Course handicaps come from each player&apos;s index and tees. Every game uses its official USGA share, strokes come off the best
              player in the match and land on the hardest holes - and they lock at tee-off.
            </p>
            <p className="mt-4 text-[15px] font-bold text-fairway-900">Slide the handicaps. This is the sentence every player sees on their card.</p>
          </div>
          <StrokeMap />
        </div>
      </section>

      {/* EVERY MATCH */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 md:grid-cols-2 md:py-28">
        <div className="order-2 mx-auto flex w-full max-w-[460px] flex-col md:order-1">
          <img
            src="/marketing/nassau-card.webp"
            alt="A Nassau match card showing front, back and overall plus presses"
            loading="lazy"
            className="w-[86%] -rotate-2 rounded-[22px] shadow-xl ring-1 ring-black/5"
          />
          <img
            src="/marketing/hole-by-hole.webp"
            alt="A hole-by-hole grid of a best ball match"
            loading="lazy"
            className="-mt-6 ml-auto w-[86%] rotate-2 rounded-[22px] shadow-2xl ring-1 ring-black/5"
          />
        </div>
        <div className="order-1 md:order-2">
          <H2 className="text-ink">Tap any match for the whole story</H2>
          <p className="mt-5 text-lg leading-8 text-slate-600">
            Hole by hole, who won it and whose score counted. Nassau legs and presses settle themselves. Nobody has to reconstruct the back
            nine from memory at dinner.
          </p>
        </div>
      </section>

      {/* AWARDS */}
      <section className="bg-[#efe9dc]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 md:grid-cols-2 md:py-28">
          <div>
            <H2 className="text-ink">Awards that write themselves</H2>
            <p className="mt-5 text-lg leading-8 text-slate-600">
              When a round closes, the app reads every card and finds the stories - the sandbagger, the collapse, the comeback. The group votes
              on the rest. Then they&apos;re revealed one at a time.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {AWARDS.map(([icon, label]) => (
                <li key={label} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-extrabold text-fairway-900">
                  <span aria-hidden="true">{icon}</span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <AwardReveal />
        </div>
      </section>

      {/* AND THE REST */}
      <section className="mx-auto max-w-6xl px-5 py-20 md:py-24">
        <H2 className="max-w-2xl text-ink">And the rest of the trip</H2>
        <dl className="mt-10 grid gap-x-12 sm:grid-cols-2">
          {MORE.map(([t, b]) => (
            <div key={t} className="border-t border-line py-5">
              <dt className="font-display text-lg font-black text-fairway-900">{t}</dt>
              <dd className="mt-1 text-[15px] leading-6 text-slate-600">{b}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* FREE / PRO */}
      <section id="pricing" className="mx-auto max-w-6xl px-5 pb-20">
        <H2 className="text-ink">Start free. Go Pro when the trip&apos;s on.</H2>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl border border-sand-200 bg-white p-7">
            <p className="font-anton text-3xl text-ink">Free</p>
            <p className="mt-1 text-sm text-slate-500">Everything to run the competition</p>
            <ul className="mt-5 space-y-2.5 text-[15px] text-slate-700">
              <li>✓ Teams, rounds, courses and tee times</li>
              <li>✓ Handicaps with official allowances</li>
              <li>✓ Score totals, matches and live standings</li>
              <li>✓ Join codes, profiles and friends</li>
            </ul>
          </div>
          <div className="rounded-3xl bg-fairway-900 p-7 text-white" style={FAIRWAY}>
            <p className="font-anton text-3xl text-accent">Pro</p>
            <p className="mt-1 text-sm text-white/75">One upgrade per tournament - everyone in it gets Pro</p>
            <ul className="mt-5 space-y-2.5 text-[15px]">
              <li>✓ Live hole-by-hole scoring that works offline</li>
              <li>✓ Every game: match play, Nassau, Stableford, skins and more</li>
              <li>✓ Awards, voting and the big reveal</li>
              <li>✓ The Clubhouse, Trip Wrapped and custom backgrounds</li>
            </ul>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 pb-16">
        <h2 className="font-anton text-4xl text-ink">Questions</h2>
        <div className="mt-6 divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between font-display text-base font-black text-fairway-900">
                {q}
                <span className="ml-3 text-xl leading-none text-slate-400 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-[15px] leading-6 text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-fairway-900 text-white" style={FAIRWAY}>
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-5 py-20 md:flex-row md:items-end md:justify-between md:py-24">
          <div>
            <p className="font-display text-sm font-extrabold text-mint-soft">Your trip, this weekend</p>
            <p className="mt-2 font-anton text-5xl leading-none sm:text-7xl">
              <span className="text-team-north">0</span>
              <span className="mx-3 text-white/30">-</span>
              <span className="text-team-south">0</span>
            </p>
            <H2 className="mt-4 max-w-xl">Set it up tonight. Play for points by the weekend.</H2>
          </div>
          <a
            href="/signup"
            className="shrink-0 rounded-2xl bg-accent px-8 py-4 font-display text-lg font-extrabold text-ink shadow-[0_10px_30px_rgba(194,162,78,.35)] transition hover:brightness-105"
          >
            Start your tournament - free
          </a>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}
