# TourneyBirdie - pending work

Running log. Newest session at the top of each section. When something ships,
move it to "Recently shipped" with the date, don't delete it - the history is
what stops us rebuilding something twice.

Last updated: 8 December 2026

---

## Blocking a real launch

These are the things that stop you inviting people who are not you.

- ~~Real SMTP~~ - DONE 8 Dec 2026: Resend on tourneybirdie.com (verified),
  Supabase custom SMTP from hello@tourneybirdie.com, 100 emails/hour, five
  branded templates. Test sign-up email arrived in the inbox, branded.
- ~~Error monitoring~~ - DONE in Bundle I without Sentry: crashes land in the
  `error_log` table (Supabase, Table Editor). Sentry stays optional later.
- **Database backups / point-in-time recovery.** Supabase dashboard, paid
  tier. One bad migration currently has no undo.
- **Pro billing - built (Bundles F and I), not switched on.** Needs Stripe
  keys in Vercel; see "Turning on payments". Kept off on purpose for now.

## Deployed (as of 7 Dec 2026)

Everything through Bundle AL is live on main, SQL run through bundleAK.sql.
Bundle AM is live (8 Dec 2026). Bundle AN (no SQL) is waiting to deploy.
stark_young_setup.sql has been run (the real Stark-Young Invitational, SWAGGY).

Setup done 8 Dec 2026: CRON_SECRET replaced in Vercel and cron-job.org
(every 10 min), /setup check 28/35 green - the rest is Stripe (off on
purpose) and hand checks. NEXT_PUBLIC_SITE_URL added in Vercel (picked up on
the next deploy). ANTHROPIC_API_KEY confirmed working.

## Before inviting real groups (status 6 Dec 2026)

- [ ] **Full test pass on real phones** (TourneyBirdie_Full_Test.xlsx). Not
  run yet - nothing since Bundle I has been tried on a device.
- [x] **Setup check** - done 8 Dec 2026 (28/35 green; the rest is Stripe).
- [x] **Round clock** - cron-job.org every 10 min, done 8 Dec 2026.
- [x] **Real email (Resend)** - done 8 Dec 2026.
- [x] **Push notifications confirmed on a real device** - all 26 pushes
  arrived on TJ's iPhone, 8 Dec 2026.
- [ ] **Pro price decided**, then Stripe switched from test to live.
- [ ] **Database backups** (Supabase Pro).
- [ ] **Landing page screenshots** from the test pass.

## Needs a design decision before it can be built

- ~~**Batch 4 - friends rivalry and head-to-head records.**~~ Built in
  Bundle L as profiles: head to head, best partner, nemesis, career.
- **Season series.** Linking tournaments across years into a standing.
- **More than two teams.** Structural - teams are A and B throughout the
  scoring engine, the draw engine and the leaderboard.
- **Other tournament templates** beyond the current Ryder-Cup shape.

## Known incomplete in the app

- Coin toss uses team colours and names - teams have no logo field to draw.
- Pro and Birdie Boss are free until billing is switched on (Bundle F).

## Engineering debt

- **Automated tests STARTED 23 Aug.** `npm test` runs 10 tests over the draw
  engine, the field grouping, the snake draft and the score labels, using
  Node's built-in runner through tsx - no new dependency. Verified they catch
  the historical dropped-player bug. Bundle J adds 15 scoring-engine tests
  (100 total) - the two handicap implementations that disagreed are now one
  engine. Still to cover: the offline queue.
- **Audit every query against its mapper.** `loadRoundSetups` mapped
  `started_at` without selecting it, which made a working Start round button
  look dead across two sessions. A crude scan found that one; only two others
  were hand-checked. Worth doing properly once.
- **Four files over 900 lines** - `scoring.ts`, `queries.ts`,
  `manage/[code]/page.tsx`, `SetMatchupsScreen.tsx`. Not urgent, but that is
  where bugs hide.
- ~~Stale README~~ - rewritten in Bundle I.
- **Test data cannot cover roster-add flows.** Seeding an approved member who
  is not yet on the roster needs a real `auth.users` row, which SQL cannot
  fabricate. Requires signing up Gmail +alias accounts once, after which the
  seed can pick them up.

## Recently shipped

**24 Aug 2026 (second bundle) - notifications**
- FOUND AND FIXED: quiet hours SILENTLY DROPPED notifications. Anything
  generated between 10pm and 6am was discarded and the reminder log marked it
  sent, so it never retried. The night-before reminder was the worst case - it
  hangs off a calendar DATE, so it fired around 10pm, inside quiet hours, and
  could vanish entirely with nothing reporting it.
- Reminders now hang off the REAL tee time (round_date plus arrival_time), so
  the evening-before reminder lands in the evening. Added a 45-minute
  "you are on the tee" warning.
- Notifications are now RECORDED, one row per recipient, delivered or held.
  That gives the notification centre its history and lets a held one wait for
  morning instead of vanishing.
- Critical notifications bypass quiet hours: teeing off soon, the tee warning,
  a round starting, and an organizer changing your score. The test was "could
  you have acted differently if you had known at 2am" - for a tee time yes, for
  a birdie no.
- NOTIFICATION CENTRE on Profile (lost in Bundle 1, restored as "Recent" in
  Bundle H): everything you were sent, newest first, with unread marks,
  mark-all-read, and tapping through to where it happened.
- New triggers: comments on a feed moment, a nudge to whoever is holding up a
  round (and to the organizers who cannot close it), and a handicap-missing
  reminder to the player rather than only the organizer.
- 6 more tests, 24 total, covering quiet hours, criticality and the hold queue.

**24 Aug 2026**
- CLUBHOUSE SPLIT into Feed, Chat and Photos. Scoring callouts were posted as
  chat messages, so a busy round buried real conversation under automated
  lines and the unread badge meant nothing. Callouts now land in a Feed tabbed
  by round, each one commentable; Chat is people talking only.
- Snowman wording fixed - "put a snowman on the par 5 2" now reads
  "Swaggy snowmanned hole 2. Ice in his veins."
- Teams lock for the WHOLE tournament once any round has started (TJ's call),
  not just while a round is live.
- Finishing a round is BLOCKED until every score is in (TJ's call). It used to
  warn and allow.
- Leaders: even column widths, and a best-ball section showing where each pair
  stands on a 2v2 round.
- The Nest: live block moved to the top, and the Front 9 / Final counters -
  which read 0 of 8 all day on a hole-by-hole round - are replaced by cards
  going and furthest thru while a round is live.

## Bundle AY - Earned birdies (bundleAY.sql first)

- 16 achievements (Comeback and Flock Leader wait for comeback/invite tracking).
  Counted in SQL straight from saved scores (achievement_metrics): rounds,
  trips, places, birdies, eagles, aces, 8s, best round vs handicap, net-par
  streak, trips won, undefeated trips, round awards, trips run, series trips,
  complete cards. Levels never go down.
- refresh_my_achievements() runs once per visit from the reveal; new levels
  give the birdie (owned_items, source earned) and queue a reveal.
- Reveal now plays a queue: custom birdie + every unlock, one card at a time,
  "Next" / "Let's go". Waits while a round is being scored. Also on Home.
- Profile: Trophy case (earned count + next up bar). /achievements page.
- Locker: locked earned birdies say what it takes.
- The 6 Earned images with text banners are in as placeholders - swap the
  logos when the clean versions arrive (same file names).
- [ ] TJ to run bundleAY.sql (my rollback test on the live database was blocked).

## Bundle AZ1 - Sports collections (bundleAZ1.sql first)

- 8 sports collections, 48 birdies (Hardwood, Gridiron, Diamond, Rink, Pitch,
  Court, Fight Night, Pit Lane). unlock = legend, $2.99 each; free while
  cosmetic_locks is off. Logos in public/avatars/logos, cards drawn by the app.
- can_use_avatar: earned and season birdies are never free, even in the beta.
- Long birdie names shrink on the card.
- Art status (9 Dec): Earned 12 of 18 usable (6 have text banners), Golf 40 of
  54 made but 21 have text banners and several drifted to a glossy style -
  waiting on TJ's call before loading. Remaining prompts run tomorrow.

## Bundle AX - First pick + Locker (no SQL; needs AW)

- First pick (/choose-avatar): the Starter Six in a 2x3 grid, the card flips
  up with the birdie's call, "This is me", then straight to notifications. No
  tabs, prices or locks. Custom birdies already given to a player show first.
- Locker (/locker): pinned preview, tabs Birdie / Border / Nameplate. Birdie tab
  = "Made for you", then one row per collection with a count; tap for the card,
  locked ones say how to unlock. /profile/customize and /profile/avatar now
  forward to /locker. Profile button is "Change look"; Founding Flock badge.
- Cards are drawn by the app (BirdieCard) from the badge + name/class/tagline,
  so new birdies only need one image.
- While app_flags.cosmetic_locks is off, Boss borders and nameplates are free
  for everyone (useBirdieBoss().hasBossPerks). Boss reactions stay Boss-only.
- Old AvatarFlow / choose-style are no longer reached from the app (left in place).
- [ ] Deploy after the Stark-Young trip (13 Dec).

## Bundle AW - Birdie collections foundation (SQL only: bundleAW.sql)

- Plan doc: "TourneyBirdie birdies - tiers, unlocks, shop and image prompts"
  (claude.ai artifact 5faxXU59sW7pkDUqyr3wkW) - Plan, Image prompts, Code proposals tabs.
- app_flags.cosmetic_locks = OFF: every public birdie stays free until the Shop
  (bundle BA). Special birdies stay grant-only.
- collections (starter_six, originals, seasonal_classics, special_access);
  avatars.collection_id + avatars.tagline (taglines now in the DB).
- owned_items (who owns what + source); avatar_grants copy in automatically.
- profiles.plan (novice/boss/legend, synced from is_birdie_boss) and
  profiles.founding_flock. Everyone who signs up while locks are off gets the
  Originals + Seasonal Classics (Founding Flock).
- can_use_avatar() is the single check; set_my_avatar uses it; the profile
  trigger blocks players from setting plan, founding_flock or a locked birdie.
- grandfather_current_looks(): run again on the day locks turn on.
- Next: AX (first pick, Locker, profile cleanup, app-drawn cards).

## Bundle AV - Custom trip birdies + "New birdie" reveal (bundleAV.sql first)

- Seven special-tier birds for the Stark-Young Invitational (sort 1000-1006):
  Robin_TheMember (Colum), Roadrunner_The703 (Connor), Pigeon_SwingTheorist
  (Henry), Pelican_SimRat (Matt), Nuthatch_PreShotRoutine (Nik),
  Crane_AllTheGear (Shiv), Kingfisher_EarlyCelebrator (Swaggy). Logos and
  cards in public/avatars. Not granted to anyone yet.
- Bird picker only shows the special birds you were given (it used to show
  every special bird, locked, to anyone holding any grant).
- profiles.avatar_reveal_pending + my_avatar_reveal() / ack_avatar_reveal():
  when set, the next tournament visit shows a face-down "New birdie" card,
  tap to flip, "Let's go" clears it. Shown once, across devices.
- To assign: assign_birdies_TEMPLATE.sql (emails in, grants + sets the bird +
  turns on the reveal, only for the accounts listed).
- [ ] Assign the 7 birds once TJ sends the emails (reveal day).

## Bundle AU - Clubhouse opens on Chat (no SQL) - DEPLOYED 9 Dec 2026

- Clubhouse now opens on Chat, and Chat is the first of the three tabs
  (Chat, Feed, Photos). The first-visit tip matches the new order.
- Data change 9 Dec (SQL, not in a bundle): SWAGGY teams swapped so Team
  Stark is blue (side B) and Team Young red (side A) - the app always draws A
  red and on the left. TJ on Team Stark, Swaggy on Team Young, both captains.

## Bundle AT - Clubhouse shows names for people not on a team yet (no SQL) - DEPLOYED 9 Dec 2026

- Chat, photos, photo comments and Feed comments looked the sender up on the
  roster only. People who joined with the code aren't on the roster until an
  organizer puts them on a team, so they showed as "Member" / "Someone".
  New useMemberNames hook fills those from public_profiles (full name, else
  @username). Spotted by TJ on SWAGGY, 9 Dec.

Final rehearsal 9 Dec (FINAL1 copy of SWAGGY, deleted after): night-before
held without groups and sent once (R1 only) after; all five rounds matched the
independent key (0-0, 0-6, 2.5-1.5, 0-6, 3-3; trip 5.5-16.5 B); playoff
trigger A/none correct. Known, post-trip: if every round closes in the same
cron run, finalizeRound's stale `setups` means no round sees itself as last,
so trips.final_points/winner_team aren't written (champion screen is live, so
only profiles/series are affected). Fix: re-read unfinished rounds in
finalizeRound before deciding there's a next round.

## Bundle AS - night-before message waits for groups (no SQL) - DEPLOYED 9 Dec 2026

- The 6-9pm "Round N tomorrow - your group and strokes are in the app" push
  now only goes once the round is actually ready (groups/matchups made), and
  only for the first round of that day. Waiting doesn't use up the once-only
  slot, so groups made at 8:30pm still get the message at the next check.
  Found 9 Dec: SWAGGY teams are revealed Thursday night, after 6pm, and both
  Friday rounds would each have sent the message before any groups existed.
- Backup message says "1 player", not "1 players".

## Bundle AR - playoff winner and trip backup (bundleAR.sql FIRST) - DEPLOYED 9 Dec 2026

- Playoff winner: new trips.playoff_winner ('A'/'B'). Manage > Scoring has
  "Playoff winner: Not played / Team A / Team B" under Defending champions.
  On a level finish it beats a defending champion. Champion screen ("Champions
  - won in a playoff"), Trip Wrapped, the standings card ("wins it in a
  playoff" / "Level on 11 - time for a playoff") and the Nest's final line all
  use it. A trigger keeps trips.winner_team (profiles, career, series) in step
  whichever is saved first. Tested in a rolled-back transaction on SWAGGY:
  level no playoff -> null, playoff B -> B, 12-10 -> A, level again -> B.
- Download a backup: Manage > Basics. Reads 35 tables for the trip (paged past
  1,000 rows, ids batched 100 at a time) into one JSON file; share sheet on
  phones ("Save to Files"), download on computers. Read-only. Every table has a
  member read policy, so organizers get everything. No restore screen - restore
  is done by hand from the file if ever needed.
- Ending the tournament now reminds organizers to pick the playoff winner first.

## Bundle AQ - clunky spots fixed (bundleAQ.sql FIRST) - DEPLOYED 8 Dec 2026

From the 8 Dec walkthrough as a brand-new organizer.
- Join with just the code: new trips.open_join (default on; MCK2026 off).
  request_to_join lets people straight in when it's on, and promotes anyone
  already waiting. Manage > Basics has "Who gets in with the code". The join
  screen says "Join"; open trips go straight to the handicap step.
- One popup at a time: the tab tour no longer starts by itself (replay from
  Trip > Rules / Manage), Skip has no "are you sure?", the duplicate Home
  welcome hint is gone. The trip's how-it-works sheet + per-tab tips remain.
- Create flow: no Pro sales page first (Pro is on while in preview; Free +
  finish-screen upsell once billing is live), 7 steps and 7 bars, join code
  suggested from the name (auto-bumped if taken), Next always says what's
  missing, town before state, end date follows start date, plain player-count
  help, USGA rating/slope link and an honest note when they're blank, rounds
  start from the Ryder Cup plan with the chosen plan marked, blank tee times
  stay blank (no fake times feeding reminders). Finish goes to Manage.
- State picker no longer turns "Ca..." into "CA" mid-word.
- Wording: sentence case across main labels, Home join box "Join with a
  code / Join", plain scramble handicap line, one "N open spots" row in
  Manage > Players, Manage header no longer says "approve who gets in".

## Bundle AP - signup shows what's required, notifications walkthrough (no SQL) - DEPLOYED 8 Dec 2026

Data cleanup done 8 Dec 2026 (by SQL, not in this bundle): 21 test tournaments
deleted - only MCK2026 and SWAGGY remain. Nik Hendricks' account removed so he
can sign up fresh. Names filled for Joe Gowdy, Dylan Cole, Anthony Palladino,
Hank Friedricks (profiles, MCK2026 roster, and 100 auto callouts/moments that
said @username). ~12 storage files from deleted test trips remain (Supabase
blocks SQL deletes; harmless). Test alias tjstark2+test1 still exists.

- Signup: red * on every required field, intro line says so. Create account is
  never a dead grey button - tapping it with gaps marks each missing field in
  red with what to do, plus "N things are missing".
- New shared lib features/notifications/pushSetup.ts (device detection, status,
  enablePush, 3-day "Later" snooze). Settings, the walkthrough and the card all
  use it.
- PushSetupGuide: iPhone in Safari gets 4 numbered steps (Share, Add to Home
  Screen, open from icon and sign in again, Allow); Android / home-screen app
  gets one button; blocked and unsupported get plain instructions.
- New first-run step /turn-on-notifications after picking and styling a bird
  (skipped automatically when already on).
- "Get tee times on your phone" card on Home and The Nest, phones only, until
  set up. "Later" hides it for 3 days on that phone.
- To eyeball after deploy: the card in The Nest on an iPhone in Safari, then
  the same after adding to the home screen.

## Bundle AO - Profile and Settings split (no SQL) - DEPLOYED 8 Dec 2026

Phone notification test, 8 Dec 2026: all 26 pushes the app sends were fired at
tjstark2's phone (cron-driven round clock on PUSH01, then client-triggered ones
from the Kellogg account) and every one arrived. Note: TJ's home-screen icon is
named "TourneyBirdieA" - the app's own name is fine.

- Profile is now just you: bird, name, stats, partners, awards, tournaments.
  "Customize my Birdie" and "Edit profile" sit under the hero.
- New gear icon -> /settings: Account (opens the edit screen, which now shows
  the sign-in email and returns to Settings), Membership, Notifications, Your
  data, Appearance inline, Sign out at the bottom.
- New screens: /settings/membership (Birdie Boss, activation code, purchases;
  Stripe returns land here), /settings/notifications (settings + recent
  history), /settings/data (export / delete).
- Notifications simplified: one "What buzzes your phone" list, live action and
  chat as 3-way choices, quiet hours on one row. Organizer alerts only shown to
  people who own or organize a tournament. New "Turn off" for this device.
- Settings added to the account menu and the trip More tab. Boss sticker
  prompt now opens Membership. Old /profile?upgraded= links forward to
  Membership.
- To eyeball after deploy: Profile hero buttons, Settings list, Notifications
  screen on the phone and in dark mode.

## Bundle AN - full Stark-Young dress rehearsal fixes (no SQL) - DEPLOYED 8 Dec 2026

Tested on SWAGT1, a copy of SWAGGY with 8 test players: all five rounds built
with the app's own buttons, 720 hole scores, every round finished by the
engine and checked against an independent answer key - strokes, nets, match
results, the 1.5-a-place net cut with a countback tie, caps, totals (final
5.5 - 16.5, exact). Fixed:

- [ ] **Build groups / fun draw kept overwriting booked tee times** with a
      10-minute gap (12:09 became 12:10, 6:45 became 6:46, 8:15 became
      8:16). Both builders now keep the round's tee times unless the
      organizer changes the first time or the gap; the gap starts from the
      round's own times.
- [ ] **Two rounds in a day.** The morning round stays open (3 hours after
      the last score) after the afternoon round opens, and Home showed the
      EARLIER live round - Friday noon players would land on Shadow Hills'
      finished card. Home / Match Center / score entry now follow the newest
      live round, and the round clock closes the earlier round as soon as the
      later one opens if every card in it is complete.
- [ ] **"Clinched" line** on the standings card once a team reaches the
      winning number (13.5 of 22 read as an open race).
- [ ] **Rules screen tie line** said "the defending champion keeps the cup"
      with nobody defending - now uses a house rule about ties/playoffs if
      there is one, else names the defending team, else says it's a tie.
- [ ] **Net points spelled out**: How it works, Rules > Formats, the round
      review and the next-round card say "score 1.5 points each" (and the
      round card adds "The 4 lowest nets score 1.5 points each - 6 points").
- [ ] **Casual round note** no longer says "the matches use the round's
      allowance" when there are no matches.
- Tests: two-rounds-a-day focus, 1.5 dead heat on the cut (0.75 each).

Seen and left alone (by design): snowman/worst-hole awards use the raw score
typed, totals use the capped one; scramble rounds produce no individual
awards (team ball); a scramble has no individual net board.
Known, not fixed: a match's label keeps the tee time it was built with if
the tee time is edited afterwards (rebuild the matchups to refresh it).

## Bundle AM - Stark-Young Invitational: course photos, net points per place (no SQL) - DEPLOYED 8 Dec 2026

- [ ] **Course photos and banner.** Six trip-specific scenes in
      public/backgrounds (bg_sy_header, bg_sy_shadow_hills, bg_sy_greg_norman,
      bg_sy_dunes, bg_sy_classic_club, bg_sy_stadium), phone and desktop
      versions. Not in the public picker - only the SWAGGY trip uses them.
- [ ] **Individual net: points for each place.** Round game setting
      ("Points for each place", Manage > Rounds > the round's game). Default
      1. Sunday at Stadium is 1.5: four places x 1.5 = 6 points. Engine,
      standings, net boards ("In the points - 1.5 pts") and the Scoring tab
      total all use it. Stored in rounds.game (placeValue) - no SQL.
- [ ] **The real tournament (stark_young_setup.sql - already run).** SWAGGY:
      5 courses on white tees with hole pars and handicaps, 5 rounds with
      tee times, games, allowances and points (0/6/4/6/6 = 22, 11.5 wins),
      10 house rules, Pro on, banner and course photos. Teams unassigned on
      purpose - picked in person Thursday.

## Bundle AL - activation code, one net, dark mode (no SQL) - DEPLOYED 8 Dec 2026

- [ ] **Activation code "boo420".** "Have an activation code?" on the first
      Create screen and in Profile > Membership. A good code comps the
      account: Birdie Boss now, and Pro free on every tournament they run -
      even after billing goes live. Checked on the server, never shipped in
      the app. Change or add codes with ACTIVATION_CODES in Vercel (comma
      separated). Recorded in purchases as source "comp".
- [ ] **One net number everywhere.** The live board, the leaderboard +/-
      and the confirm sheet now all use the engine's rule (the one stored at
      close): the game's allowance in a net or Stableford round, the full
      handicap otherwise. Before, the leaderboard showed the match allowance
      until close and then switched, and the confirm sheet used match strokes.
      Team-ball rounds keep the side's strokes on the confirm sheet.
      Also fixed: a 9-hole round's net to par was against the 18-hole par
      until the round closed (players showed ~36 under).
- [ ] **"Point impact" is now "Best round"** - the lowest single-round net
      of the trip, e.g. "Best round · -14 net, R3". Point impact ranked on
      the same points as MVP, so it never said anything new.
- [ ] **Dark mode.** Profile > Appearance: Light / Dark / Match phone. Saved
      per device, applied before the page paints (no white flash). The front
      page and about/contact/privacy/terms always stay light. Done as one
      stylesheet (src/app/dark.css) re-colouring the light classes, so new
      screens are covered as long as they use the same classes. Needs an
      eyeball on every screen once deployed.
- [ ] **Branded account emails** (not code - pasted into Supabase): five
      templates in tourneybirdie_emails/ (confirm signup, reset password,
      magic link, invite, change email) with subjects. Needs custom SMTP
      (Resend) for the sender to read "TourneyBirdie".

Answered: award lines ("chirps") are hand-written templates the app picks
from the scores. With ANTHROPIC_API_KEY set in Vercel, an AI pass rewrites
them for the group after each round, and scorecard photos can be read. With
no key, the templates are used and photo fill doesn't work.

## Bundle AK - a full trip played on LAB07 (bundleAK.sql FIRST) - DEPLOYED 8 Dec 2026

Built LAB07 Deep Test from scratch through the real create wizard and Manage
(2 courses, 8 test players incl. a plus handicap and one with none), then
played 4 rounds and checked every number against an independent scorer:
- R1 best ball Nassau with automatic presses (7 presses) + skins: every leg,
  every press, the 1 - 3.33 split, the net board and all 18 skins matched.
- R2 scramble (35/15) and alternate shot (50%) per tee time: matched, 2 - 0.
- R3 singles with a halved match: matched, 2.5 - 1.5. Reopened, fixed one
  hole on a signed card, re-finished: 2 - 2, as expected.
- R4 9 holes on the back nine, Stableford + net bonus, a tie on 25 pts
  split on countback: matched, 6 - 2. AJ's back-nine confirm fix works live.
- Ended: Hawks 11 - Owls 7.33, champion screen and Wrapped correct.
Also verified live: AJ's offline sending from any screen, time zone follows
the State, rating/slope typo check, Nassau hidden on 9 holes, capped totals.

Fixed:
- [ ] A reopened round could close itself again on the next round-clock
      tick (everyone had signed, last score hours old) - often before the
      fix went in, posting the old result. Reopened rounds now stay open
      until the organizer finishes them. Reopen dialog and guide say so.
- [ ] Players with NO handicap weren't locked at tee-off, so setting their
      handicap later rewrote finished rounds on screen (nets, skins) while
      the posted points stayed. Now locked as 0 - what they played off.
      (bundleAK.sql: trigger + backfill; MCK2026 excluded.)
- [ ] Awards: Cinderella said "Won by 6" for a match won 7&5 (it counted
      holes over all 18), and in stroke play could name the side that won
      more holes but lost on strokes. Now uses the real result.
- [ ] Awards: new "Hole in One" award - an ace only showed as an "eagle".
- [ ] Sandbagger line "clear of everyone" when someone else scored better.
- [ ] Strokes line on 9-hole rounds: "gets 20: holes 10-18 (2 on all)" -
      now "two on every hole, plus a 3rd on 13, 15". 3rd strokes listed.
- [ ] Wrapped / leaderboard MVP tie now says "level with X, better net
      average". "Point impact" no longer always names the MVP again.
- [ ] Live net board said "at this round's allowance" but uses the full
      handicap in match rounds - label now says which.
- [ ] Round summary "Scramble, stroke play (varies by tee time)" when every
      group played match play - now names each tee time's game.
- [ ] Test players box stuck on "Adding..." after an invalid handicap.
- [ ] Players tab handicap editor: no range check (99 saved), silent failure,
      plus shown as "-1.5". Now +1.5, range-checked, says when it fails.
- [ ] Missing-handicap warnings pointed to the Players tab - the boxes are
      on Teams & Captains.

Noted, not changed (design calls):
- A player's "net" appears three ways: live board (full handicap), leaderboard
  +/- (game allowance until the round closes, then full), confirm sheet (match
  strokes). Each is labelled, but it's a lot.
- New rounds default to the day after the last, even past the trip's end;
  a new round's first tee time doesn't look at another round that day.
- Awards already stored for a round keep their old wording until that round
  is re-finished.

## Bundle AJ - long test: offline scores, the round clock, typed totals (no SQL) - DEPLOYED 7 Dec 2026

A long code-and-live pass focused on scoring. Things that could lose or
change a score:

- [ ] Offline queue race: when signal came back, the phone sent its saved
      scores from a copy taken at the start. A hole fixed while that was
      running could be overwritten by the old number, and a successful old
      send could wipe the newer one still waiting. Each queued score now has
      a ticket, the queue re-reads before every send, re-sends a fix typed
      mid-flight, and only one send runs at a time. New test (fails on the
      old code, passes now).
- [ ] Saved-offline scores were only sent while that round's scorecard was
      open. They now send from any screen, every 30 seconds and when the
      phone comes back online or the app comes back to the front (signed in
      only).
- [ ] Confirming a card with a hole still waiting to send locked the card
      first, so the waiting score was refused and dropped - the total counted
      it but the match didn't. Confirm now sends waiting scores first and
      refuses to lock if any of that player's are still stuck ("no signal -
      confirm again once you're back in signal").
- [ ] 9-hole rounds on the back nine: the phone sent a total with no front
      nine, which the database refuses (checked live). Players couldn't
      confirm their card. The 9-hole total now stands in as the front nine,
      same as the server.
- [ ] The total written when a card fills up was the raw total; the confirm
      screen and the server use the total after the max-score cap. Now all
      three agree, and the server rewrites an unsigned card's total at close
      instead of skipping it.
- [ ] A score the database refuses on permissions (the player was moved to
      another group mid-round) looked like "no signal", sat as waiting and
      was later dropped silently. It now says so straight away.
- [ ] The two-phone check added earlier in AJ asked the server before saving.
      On a weak "connected but nothing loads" signal that could hang the
      Confirm button. It now gives up after 2.5 seconds (or skips when
      offline) and saves as before.

The round clock:
- [ ] 9pm close no longer cuts off a group that is still scoring: it waits
      until nobody has scored for an hour (twilight tee times in summer).
- [ ] A later group that hasn't teed off yet holds the automatic close: an
      8am group finishing at noon can't close the round on a 3:30 group
      before it hits a shot (and no "closes in 30 minutes" push either).
- [ ] Changing the State in Manage now moves the time zone with it, unless
      someone picked a zone by hand. Off-list zones show "Detroit", not
      "America/Detroit". (Time-zone maths itself checked across DST: fine.)

Typed totals (free tournaments):
- [ ] Front 9 / final gross now say what's wrong before saving: not a whole
      number, out of range, or a final lower than front + 9 - usually the
      back nine typed as the final ("If 47 is the back nine, enter 92").
      Same check on the team (scramble) score screen. New test.

Setup:
- [ ] Nassau is hidden on 9-hole rounds (it scored as plain match play), and
      a Nassau switches to match play if the round is changed to 9 holes.
- [ ] Saving a course's pars / stroke indexes now says which rounds on that
      course are live (strokes change straight away) or finished (keep their
      points until reopened and finished again).
- [ ] Quick setup's missing-handicap warning now says what really happens:
      pairing puts them last, scoring treats them as scratch.
- [ ] Organizer handicap edit shows "+2" not "-2" for a plus handicap.
- [ ] Older iPhones (iOS 15.0-15.3): removed `Array.at` from the scramble
      team-handicap maths.

Earlier in AJ (before this pass): two-phone conflict warning on a hole,
tee change warning once a round has started, "Be there" hidden on finished
rounds, profile pill shows the team, "Fun draw (Pro)" label, uneven-teams
pairing copy, win / retain number warnings, course rating / slope typo check
(manage and create), no duplicate Stableford / net bonus side game, the
partner-rule subtitle, and per-tee-time singles points (were 0.5 a match).

Checked and fine: time zones across DST, stroke dots vs the engine, skins
carryovers, plus-handicap entry on join, live tabs and Wrapped on LAB05 (no
console errors). Individual points credit each partner the full match point
(Ryder Cup style) - by design, so player points add up to more than team
points.

Still known, not fixed: the unsigned-card front nine at close isn't capped;
a scratch (0) golfer shows amber "missing" in the roster (older rows used 0
for blank); queued scores the database refuses after the round closed are
dropped without telling the player.

## Bundle AI - scoring engine cross-check (no SQL) - DEPLOYED 7 Dec 2026

Ran the scoring engine against two independent scorers (written separately
from the app, from the USGA rules) on 63,000 random rounds: every game
(singles, best ball, scramble, alternate shot, shamble, Stableford,
individual net, casual), match / stroke / Nassau with presses, 9 and 18
holes (front and back), plus handicaps, per-player tees, every allowance,
all three max-score caps, skins (carry / no carry, round / per tee time),
net side games, uneven teams, half-finished rounds, two tee times with
different games, and the best ball partner rule (6/7/8 drives, app picks).
Compared every match label, status, strokes per player and per side, net
totals, Nassau legs and presses, every player's gross / net / Stableford,
side-game shares, skins, and the round's points.

Found one bug, now fixed:
- Rounding: a 9-hole 2-person scramble with course handicaps -1 and 9 has a
  team handicap of exactly 0.5, which should round to 1 stroke. Floating
  point made it 0.49999999999999994 and the team got 0. Any handicap that
  lands exactly on .5 after a percentage could be hit. Rounding now ignores
  that dust (engine and the older fallback path, which also rounded -2.5 to
  -2 instead of -3). New test.

After the fix: 0 differences across all 63,000 rounds.

Also fixed (free / totals rounds): alternate shot with a player on his own
halved his handicap - hole-by-hole counts him twice (he hits every shot).
Totals now do the same.

## Bundle AH - more missing spaces (no SQL)

Checked live after AG: a captain's draft with an odd player finishes and
locks; a draft across tee times regroups the tee times to match (TJ drafted
into 8:00 moved there, Cy and Dee moved to 8:10); the watch-from-home page
shows the right nets for a free round on a course with no holes; captains,
House Rules, the points-race / defending settings, and deleting a tournament
(typed join code, back to home) all work.

Fixed: the dropped-space bug also hits text right after a bold/linked word -
"deletes LAB06 Retestand all of its rounds". Ten more places (the delete
warning, the Organizer guide, the points race, the Rules screen). The test
now checks text after elements as well as values.

## Bundle AG - captain's draft with uneven teams (no SQL)

Checked live after AF: a spin-the-wheel draw with an odd player now saves
exactly what was drawn (Cy v Fin landed in the database); the end-tournament
warning names the unfinished round; spaces are back. Reopen tournament ->
reopen a hole-by-hole round -> change two scores -> refinish -> end again:
the cut tie went to countback (TJ over Eve on the back nine, checked by
hand), the trip flipped to Reds 5-3, the stored result updated and the
champions screen showed again.

Fixed:
- Captain's draft could never finish with uneven teams: it assumed both sides
  of every match had the same number of seats, so the short team stayed "on
  the clock" with nobody left to send. Seats now come from each side of each
  match; Undo takes back the right team's pick.
- A draft ignored tee times, so a player teeing off at 8:10 could be drafted
  into an 8:00 match. After a draft is locked, each tee time's group is set
  to the players drafted into it.

## Bundle AF - retest after AE (no SQL)

Re-ran the AE fixes on prod with a fresh LAB06 (free, 7 players, no hole
data, then Pro). Confirmed live: blank / "+2" handicaps, organizer with no
handicap flagged, roster count, start-round warning, free round with an odd
player finishes, free winners recorded net of strokes with no hole data
(A, B, B - matches the screens), draws lock with an odd player and say
"Reds" / "Drawn", moving a player moves them, Defending champions picker,
"Reds keep the trophy on 3", add-round blocked after ending, leaderboard team
names, free review copy. LAB03 / LAB04 / LAB05 stored results unchanged.

Found and fixed:
- CRITICAL: a locked draw often never reached the database. Locking wrote
  each side of each match separately, and the overlapping delete-then-insert
  writes let the stale one win - the hat drew TJ v Fin, the database kept TJ v
  Eve. Each match is now written once with both sides, in turn, and paired to
  the stored match for the same tee time.
- Missing spaces: the production compiler drops the space before a bit of text
  that holds an apostrophe entity right after a {value} ("1 playerwon't",
  "Set themon the Players tab"). Six places fixed, and a test now fails the
  build-check if it comes back.
- Ending a tournament with rounds not finished now says so in the confirm
  ("Round 2 isn't finished - its points won't count").

Noticed:
- Ending with a round unplayed still crowns the leader on screen but stores
  no trip result (series / profile won't count it). The new warning covers
  it; a rained-out round should be deleted before ending.

## Bundle AE - the browser test list (no SQL)

Ran on prod with a new test tournament, LAB05 "Edge Cases": created free from
the Ryder Cup template with 7 players (3 v 4), upgraded to Pro mid-trip,
switched to hole-by-hole, multi-tee course (Blue + White). Every result was
checked against an independent calculation and matched (Round 2 individual
net with White tees and a 3-player group; Round 3 singles; best ball 2v2 and
1v2). Fixed:

- CRITICAL: free rounds on a course with no hole data recorded GROSS winners
  when closed (the server couldn't load the course without holes, so every
  player got 0 strokes) - the opposite of what every screen showed, and it
  flipped the standings once the trip went hole-by-hole. Free tournaments
  never ask for holes, so this hit any free trip that skipped them. Strokes now
  come from the course (or the round's tee) rating and slope.
- CRITICAL: a free round with an odd player out (3 v 4 singles) could never be
  finished - "1 of 7 players has no score", but the lone player has nowhere to
  enter one in a free round. They no longer count.
- Matchup draws (slot machine, hat, wheel, draft) couldn't be locked with an
  odd number of players - the "Nobody v Fin" seat read as "the roster
  changed". Also: the reveal said "Team A - match 1" (now the team's name), a
  drawn board said "Paired for fairness", and the warning said "Admin".
- Tee times by hand: adding a player to a group left them in their old group
  too (two cards for one player). Moving now moves.
- Defending champions: nothing let an organizer set them, so "level, the
  holders keep it" could never happen. Manage, Scoring now has a Defending
  champions picker. Tested on prod: 4-4, "All square - trophy retained".
  Standings now say "Reds keep the trophy on 4" instead of "4 retains".
- Adding a round to an ended tournament is blocked ("Reopen it first") - it
  silently added points after the champions were crowned.
- No handicap stays no handicap: the organizer putting themselves on a team
  was saved as 0 (scratch) and the checklist said every handicap was set; a
  blank on Add test player saved 0; "+2" on Add test player saved as 2.
- Start round warns when players in it have no handicap ("will play off
  scratch").
- Roster said "0 of 7 spots filled" with six test players on teams.
- Leaderboard said "Team A / Team B" under names - now the team names.
- Checklist said "Hole data and tees in" on a free trip with no holes; the
  free round review said to add holes "to see strokes".
- "1 pts" on the trip guide.

Tested and working: templates, odd-player create flow, free totals entry,
free to Pro upgrade, scoring mode switch, adding tees, entering 18 holes,
per-player tees, two rounds live (start note), clear hole, mid-round tee
change, mid-round group move, finishing two rounds, deleting a finished
round, ending, champion retained on a tie, Clubhouse chat / photo upload /
comment, custom banner upload, profile stats (test trips correctly left out),
profile edit (changed and put back), friends page, series page.

Noticed, not changed:
- A player with no handicap when the round starts isn't locked - filling it
  in mid-round changes their strokes in that round (others are locked).
  Probably right (fixing a forgotten handicap), but it is an exception.
- "Build groups and matchups" pairs by handicap even with handicaps missing;
  the Pro auto-balance refuses. The free build says nothing.
- Free trips list "Fun draw instead" though every draw is Pro.
- Changing a player's tees mid-round isn't locked or warned.
- Profile holes count includes free rounds (18 a round) while the birdie /
  par split only covers hole-by-hole holes.
- Series page "Won" column is matches won, not trips.
- Untested here (need a second account): admin role permissions, invite and
  join, series / profile numbers from a real (non-test) finished trip.

## Bundle AD - the front page, rebuilt (no SQL) - includes all of AC

New front page for signed-out visitors (src/features/marketing). The design:
the hero is a live Ryder Cup style board on a mown-fairway green - the one loud
thing - and everything after it is quiet and interactive.
- Hero board: a singles round on fast-forward. 18 hole cells per match fill
  red / blue / grey, birdie dots, matches close out (4&3), team totals flip as
  points post, and a Clubhouse line narrates the last hole. Loops.
- Thursday night: the three setup steps.
- The weekend: a scroll story told in timestamps (Fri 7:40 AM ... Sun on the
  ride home). The phone sticks and swaps to the real screen for each moment;
  the timeline fills as you scroll. On phones each step has its own screen.
- Play the back nine: the interactive scorecard (plays itself until tapped).
- Nine games: pick a game, see one hole of it scored (gross, strokes, net,
  which score counted, the result). Nassau shows legs and a press.
- Strokes: slide two course handicaps, switch singles 100% / best ball 90%,
  and watch the strokes land on the hardest holes - with the same sentence the
  round card prints.
- Real Nassau and hole-by-hole cards, the looping award reveal, the rest of
  the features as a list, Free / Pro, FAQ, and a 0 - 0 closing CTA.
- Respects "reduce motion"; demos only run while on screen.
- Screens in public/marketing are from LAB04 with made-up names. Two show TJ's
  name and photo (round card, scorecard) - swap if wanted.

App fixes from the test pass:
- Two rounds live at once: the scoreboard's tentative card now names which
  round it covers ("If Round 10 ended now"), and starting a round while another
  is live shows a note that both stay open until finished.
- Points override: setting only the "to win" or only the "to retain" number no
  longer produces "77 to win; level on 77" - the other is worked out from it.
- Scorecard: "Entered on the wrong hole? Clear hole N" - wipes that hole for
  the group (with a confirm) and pulls its feed posts.
- Champions screen: remembered per account and per ending, so a second
  account on the same phone still sees it, and reopen-fix-end shows the
  corrected result again.
- Scoreboard: the trophy bird no longer overlaps the "matches still going"
  line on narrow phones.

Tested and matched the answer key this pass: per-tee-time alternate shot,
shamble, singles stroke, best ball stroke; Stableford main game with a
countback cut; partner rule with app picks (changed two results); reopen,
edit, refinish; individual net (top 8 of 16 score a point, places by net);
singles match play; ending, champions, Wrapped (11 rounds).

Still not tested end to end: a 3-player group / lone extra player, a player
with no handicap, a tee change mid-round, the defending team keeping the
trophy on a tie (code reviewed only), series page, profile stats.

Noticed, not changed (worth a decision):
- Round 3 has no slide in LAB04's Wrapped - check whether it gave no awards.
- Schedule shows points actually awarded on a finished round (R1: 82), Manage
  shows points configured (84) - unclaimed skins at the end. Same round, two
  numbers.
- Stableford bonus is offered when Stableford is already the main game.
- Partner-rule subtitle says "team picks" when App picks is chosen.
- Per-tee-time singles scores 0.5 a match vs 1 in a whole-round singles.
- Schedule shows "BE THERE" on finished rounds; player card shows HCP and
  Index twice.

## Bundle AB - the member view (no SQL) - DEPLOYED 7 Dec 2026

Walked LAB04 and LAB03 signed in as Test1 (a regular member), looking only:
Manage is blocked, no organizer buttons anywhere, Standings, leaderboard,
podium, Match Center (incl. every Nassau leg and press), match pages,
player cards, Clubhouse, champion screen, and the free watch link - all
matched what the organizer sees and the answer key. Fixed:

- [ ] Champion screen had no way out but "See the Wrapped" - someone who
      just wanted the final standings was stuck. Added "Back to the trip".
- [ ] Nassau with presses: the match card and match page said "3 pts" for a
      match that paid 7. Now "7 pts with 4 presses · 5-2".
- [ ] A deleted round's moments still showed in the feed (they lose their
      round link, so the AA filter missed them); the feed badge counted
      taken-back posts (said 9 for 5).
- [ ] Free watch link said "No scores yet" under a finished round's results.

## Bundle AA - what everyone else sees (no SQL) - DEPLOYED 7 Dec 2026

A live 16-player round (LAB04 Round 6) checked on every screen a score shows
up, for matches I'm not in: Home, Standings live board, skins board, Match
Center and each match page, other groups' scorecards, player cards, the
Clubhouse feed, the public watch link, profiles and Wrapped. Every number
agreed across screens and with the answer key, at the turn and at the finish.
What turned up:

- [ ] A fixed hole left the old story up for everyone: fix a mistyped 2 to a
      5 and the Clubhouse kept "EAGLE. Eli just poured one in", the eagle
      could still take over other people's screens, a mistyped 8 left the
      snowman hat on the player's avatar for the rest of the trip, and the
      feed kept a lead change that never happened. Fixing a hole now takes
      those back (pushes already sent can't be recalled).
- [ ] Deleted feed posts showed as "Message deleted" cards, and a deleted
      round's moments stayed in the feed with no round - both now leave.
- [ ] Watch link for free tournaments was blank all round ("No round under
      way yet"). It now shows each matchup's net totals and who won, and net
      to par for individual net. Points show 2.67 like the app (was 2.7).
- [ ] Watch link: players level on net to par show T1, not 1, 2, 3.
- [ ] Player cards: a scramble round showed "Final Net 35 - -37 to par" (the
      team's ball minus your own handicap). Now "Scramble - the side's ball,
      so no individual net". 9-hole rounds no longer show a "Front" and a
      halved "Front net"; hole-by-hole rounds drop the front-nine net.
- [ ] Looking at another group's card, How it works said "Your match" - now
      "This match". Match Center cards said LIVE twice.

### Still to test

- [x] The member view (Test1) - done, see Bundle AB.
- [ ] Clearing a score on the scorecard; two rounds live at the same time.

## Bundle Z - second test run: free rounds, 16-player dress rehearsal (no SQL) - DEPLOYED 7 Dec 2026

Ran on prod after Y2: LAB03 (free) four rounds to the champion screen, and
LAB04 (Pro, 16 players, 2 courses, 5 tees) five rounds checked number for
number against the independent answer key - strokes for every player, every
match result and label (12 Nassau presses), net / Stableford / skins shares,
countback, the max-score cap, stored round results and the final 63-71.
All matched. What turned up:

- [ ] CRITICAL: an individual net round in a free tournament had nowhere to
      enter scores - Log Round said "No matchups yet - this is a 2 v 2 group
      round". New rounds were created with a group size whatever the game.
      Field games (net, Stableford, casual) now have none, old rounds
      included.
- [ ] Finish round counted scores from when Manage was opened: left open
      through a round it said "16 of 16 players have no score" with every
      card in. It re-checks when you tap Finish.
- [ ] 9-hole free rounds asked for a "Front 9" and a "Final" - now one score.
- [ ] Free round setup and review talked about holes ("better net on each
      hole", "on the hardest holes", stroke lists by hole). Totals rounds now
      say what happens: one total per side, the difference off the total, and
      the review shows "Jay & Kip take 20 off their total".
- [ ] Individual net points from free rounds now count on the player
      leaderboard, MVP and Wrapped (hole-by-hole already did).
- [ ] Match Center net leaderboard (free): thirds showed as
      0.6666666666666666, a plus handicap as "--2", dead heats as "+1" for one
      player, and the allowance from the old Scoring tab.
- [ ] "4+ wins" with fractional points (a shared net point) - now "More than
      3.5 wins".
- [ ] Round cards showed the course's first tees (Black 74.6/141) on a round
      played off the Blue - now the round's tees.
- [ ] Champion screen puts the winner's score first (71 - 63, not 63 - 71).
- [ ] "4 matches out" when all four were decided - now "Every match decided".
- [ ] Strokes line for 37+ strokes listed all 18 holes as "a 2nd"; now "two
      on every hole, plus a 3rd on 1, 2, 3".
- [ ] Home "Live leaders" on free rounds shows net and who won; free round
      home says "Waiting on totals" instead of "Not started"; "1v1 Singles"
      instead of "1v1 Match Play"; "1 group" not "1 groups".
- [ ] 1 new test (157 total).

### Needs your call (not built)

- **The Clubhouse and Trip Wrapped are open on free tournaments.** The Pro
  tab lists both as Pro-only (locked), and so does the guide, but nothing
  gates them. Either gate them or change the Pro tab's list.
- **Skins "1 point per skin" with a pot per tee time** put 72 of the 84
  points of a 4-group round on skins - the matches barely counted. Worth a
  warning in the bonus game editor.
- **A round with no tees picked** uses the first tee set on the scorecard
  but the course's own rating on the setup screens. Make the tee pick
  required when a course has tees.

## Bundle Y + Y2 - free (totals) tournaments (no SQL) - DEPLOYED 6 Dec 2026

LAB03 is a free tournament (no Pro, totals only). Round 1 singles was set up,
started and scored through Log Round as the organizer.

- [ ] CRITICAL: Finish round was blocked forever in free tournaments ("4 of 4
      players have no score"). The check only counted per-player scores, and a
      free round saves one total per SIDE. Side totals now count for everyone
      on that side.
- [ ] CRITICAL: the stored trip result (series page, profile history, the
      champion record) ignored free rounds. Matchups were only ever worked out
      on screen, never written down, and individual net rounds read hole scores
      that free rounds don't have - so a free tournament would have finished
      0-0 or with only some rounds counted. Closing a free round now records
      each matchup's winner (net of strokes, same maths as the screens), and
      the final count includes free net rounds.
- [ ] Individual net rounds: a dead heat on the points cut lost the point
      (three players tied for the last point - nobody got it). It's now shared
      (1/3 each), the same rule hole-by-hole rounds use. Live projection agrees.
      MCK2026 is unaffected: its net round paid all 5 points, so nobody tied across its cut, and it stays 6-9.
- [ ] A reopened free round goes back to its live scores instead of keeping
      the result it closed with.
- [ ] Match Center showed gross totals only on free rounds - now "90 (net 71)",
      and the headline names who won instead of "Team B Wins".
- [ ] Round home said "Not started" on a finished free match - now Won / Lost /
      Tied.
- [ ] Free-round copy said "match play / win more holes" - free rounds are one
      total per side, lower net wins. Fixed on Log Round, How it works, Rules,
      the round editor and the round review.
- [ ] Gross rounds (handicaps Off) say "No strokes - gross scores" instead of a
      line of zeros.
- [ ] Plus handicaps show as "+2" everywhere (they showed "-2"); 1v1 best ball
      reads "1v1 Singles".
- [ ] Confirm card shows the total after the max-score cap (with "92 before max
      score" when it differs), so it matches the leaderboard, and the signed
      total saved is the capped one - the same as unsigned cards get at close.
- [ ] 4 new tests (156 total).

### Overnight run - still to do on a live browser (the browser went offline)

- [ ] LAB03 after Bundle Y: finish R1 (expect 0.5-1.5), R2 best ball totals
      (A 78, B 98 -> tied), R3 net with a three-way tie at the cut (expect
      Big 1, the last point split 3 ways), R4 9-hole singles, Pro locks, end
      the tournament and check the champion screen and series page numbers.
- [ ] LAB04 dress rehearsal (16 players, 2 courses, 5 tees) - seeded, not run.
- [ ] Edge cases: re-edit an old hole, clear a score, mid-round changes, two
      rounds live, add a round after finishing, delete a finished round.

### Known, not fixed

- Net double bogey cap on scramble / alternate shot uses one player's strokes
  on the hole, not the team's. Only matters with that cap on and a blow-up hole.
- No screen to override a free matchup's result by hand (can be done in the
  database).
- The unsigned-card total at close is capped but its front nine isn't.

## Bundle X - played as a regular member (bundleX.sql FIRST) - DEPLOYED 6 Dec 2026

Test1 (a member) opened LAB02 cold, scored their alternate-shot group through
the card, confirmed, sat through the Round 6 awards and voted.

- [ ] A member can only write or delete scores for their own group (the
      database allowed any score in the trip, and deletes weren't checked at
      all). Organizers and the server are unaffected. (bundleX.sql)
- [ ] First open no longer stacks the missed-eagle card on top of the tour:
      the tour waits its turn and the eagle card waits for the tour.
- [ ] "X+ wins" with Nassau thirds read "24.3333335+ wins"; now 24+ (and
      23.83 each is a tie). Rules and How It Works rounded too.
- [ ] Confirm-card highlights credit the pair in scramble / alternate shot
      ("TJ & Lou made 10 pars", not "TJ").
- [ ] Gross rounds: no "handed a shot" awards; net is gross.
- [ ] A typed score over the cap says "counts as 7".

## Bundle W - scorecard fixes from scoring a round by hand (no SQL) - DEPLOYED 6 Dec 2026

Round 6 of LAB02 (gross best ball Nassau, presses, 3 v 2) scored hole by
hole through the scorecard buttons, a second "phone" scoring the same group,
and a queued offline score flushed on reconnect. All matched the answer key.

- [ ] "Something else? Type it" is an on-screen stepper - the browser prompt
      box it used froze the page (and is unreliable in home-screen apps).
      Auto-advance waits until Done.
- [ ] Match Center and Standings show every Nassau leg and press while a
      match is live (was the overall only).
- [ ] The round header (thru / up / won-lost) refreshes the moment a hole is
      saved instead of lagging a hole behind.

## Bundle V - fewer, better notifications (no SQL) - DEPLOYED 6 Dec 2026

A four-match round sent every player 15-30 pushes, and opening the app late
meant tapping through a full screen per eagle.

- [ ] Lead changes and "all square at the turn" go only to the players in
      that match (the Clubhouse feed still tells everyone).
- [ ] Snowmen: Clubhouse feed and the scorer's screen only - no push.
- [ ] Live action capped at one push per player per 10 minutes; the next one
      says "(+N more in the app)". Everything is still in the bell list.
- [ ] Missed eagles / aces: one "While you were out" card, last 36 hours
      only; the scorer never sees their own again.
- [ ] Card confirmations: one nudge when the first card in a group is signed
      and one for the last person - not one per signature.

## Bundle U - scoring lab 2: uneven teams, mixed games, after-round edits (bundleU.sql FIRST) - DEPLOYED 6 Dec 2026

LAB02 (9 players, 5 v 4, par 71, a forward tee rated below par): 3v3 and
4v4 scramble, 2v1 best ball, a player alone in a tee time, mixed games per
tee time, 80% singles on 9 holes, net with a three-way tie at the cut, skins
per group with no carry, shamble 3v2, alternate shot, a handicap changed
mid-round, a round reopened and fixed, a trip that finished level. Every
round matched the answer key at halfway and at the end.

- [ ] Each round keeps the max-score cap it was played under (bundleU.sql).
      Changing the trip's cap rewrote finished rounds on screen.
- [ ] Moving a player between groups by hand now rebuilds the matchups
      (stale matches paired people in different tee times).
- [ ] Wrapped crowned a champion on a level trip; now "All square". A
      defending champion keeps the trophy on a tie (champion screen too).
- [ ] Wrapped final card: no more "Wooden Spoon: six names".
- [ ] Reopen tournament: owner only on the Manage tab too.
- [ ] Match Center names each match's own game ("3v3 Scramble", "2v1 Best
      Ball") instead of the round's ("2v2 Best Ball" on everything).
- [ ] Scramble / alternate-shot players' team scores kept off the
      individual live boards (a player alone in a tee time stays on).
- [ ] Level matches name both sides ("Ace & Pat v Kai & Vic: all square").
- [ ] Countback note only where it moved someone across the points cut.
- [ ] Awards use the capped score for net (matches the leaderboard).
- [ ] Most Improved only compares rounds of the same length.
- [ ] Finished rounds count what they paid out in "X+ wins" (a lost skin
      no longer inflates the target; presses add to it).
- [ ] Plus handicaps typed as "+2.1" on the Teams tab (was saved as 2.1).
- [ ] Push send endpoint requires a signed-in caller in the same trip.
- [ ] Quiet hours use the player's (or trip's) time zone, not UTC.
- [ ] Copy: 3-person scramble split; "no match" for a lone player.

Known, not fixed: no UI to override a match result (the code path exists
but nothing calls it; reopening the round and fixing scores is the way, and
it works). Custom scramble team split and fixed-count side game points
exist in the engine but have no setup screen.

## Bundle T - scoring lab, 11 rounds proven against an answer key (no SQL) - DEPLOYED 6 Dec 2026

LAB01 (test trip, 8 players, two tees with different stroke indexes) played
11 rounds - singles, best ball Nassau with presses, best ball stroke play,
scramble, alternate shot, shamble, net, Stableford, mixed tees + net double
bogey + skins + Stableford bonus, gross 9 holes, partner rule. Every round
checked at halfway and at the end against an independent re-implementation
of the rules (20,000 random cases, 0 mismatches). Trip 32.83-22.5 matches.

- [ ] Individual points: a Nassau now credits each leg and press a third
      (was all to the overall winner - every player was off by 0.5-1).
- [ ] "Includes X from Nassau presses" counts presses only (a skin nobody
      won was being subtracted - read 1.33, now 2.33).
- [ ] Points shown rounded everywhere (was 0.8333333333333333).
- [ ] Points totals rounded to a millionth so thirds that add up to a tie
      are a tie (trip winner, MVP, leaderboard order).
- [ ] Scorecard picks up scores entered on other phones (was "0 of 18 in").
- [ ] Stroke-play ties read Tied / Level, not Halved / All square.
- [ ] Points cut drawn once, below the last paying row; countback note only
      on real countbacks. Skins on 18 say "nobody wins it", not "carrying".
- [ ] Stableford rounds get the "If it ended now" panel.
- [ ] Partner rule with "App picks" saves on its own.
- [ ] Round review strokes refresh after changing a player's tees.
- [ ] "Live ·" label dropped once a round is final; "1 pt" not "1 pts".

## Bundle S - the player's side (bundleS.sql FIRST) - DEPLOYED 6 Dec 2026 (4791250)

Played as Test1 (a regular member): invite, join, handicap, tour, mid-round, confirm, vote. Plus Stableford / partner-rule / skins / alternate-shot rounds as organizer, all hand-checked.

- SQL: the confirmed-card lock. A player could confirm, reopen and change a hole, and the database took it. Once a card is confirmed only an organizer can change it; once a round is finished only an organizer can change anything. The app's server is never blocked.
- The scorecard puts the old number back and says "That card is confirmed - only an organizer can change it now" (it used to show the new number and retry forever).
- Invite link dead end: an unaccepted invite read as "in", so the link went to Set Your Handicap and failed. Now "You're invited - Accept and join", then the handicap.
- Plus handicaps: "I'm a plus handicap" box (phone keypads have no +; "+2.5" was saved as 2.5). Clear "+10 to 54" message. Organizer edit maps "+" to plus too.
- Late joiners: the tour goes first (awards no longer stack on it); with 3+ unseen rounds only the latest reveal auto-shows.
- Checklist: "N joined but not on a team yet - add them on the Players tab" (a late joiner was invisible).
- Switching to another live round with the same group opened on hole 18 - now resumes at the first open hole.
- "Points remaining" counts the unfinished rounds (presses made a 4-point round read 2).
- Manage round header includes bonus games (said 2 pts over a 41-point review).
- Finish/start confirm counts as a takeover (awards reveal waits for it).

## Bundle R - engine cross-check + new formats (no SQL) - DEPLOYED 6 Dec 2026 (9149bbb)

Independent calculator vs the engine on 20,000 random rounds (every format, allowance, 9/18, Nassau + presses, skins, tees, plus handicaps, caps, partial rounds, dead heats): 0 mismatches. Browser: fix-a-score after the tournament ended (re-crowned correctly), Stableford on the back nine, alternate shot 4 v 3.

- Alternate shot, uneven teams: a player on his own now plays off his full handicap (was halved like a pair - a 30 gave the pair 7 strokes instead of getting 8).
- Every-card-in banner now uses the hole-by-hole cards (totals only post on confirm, so it never showed for unconfirmed cards).
- Last hole: saving an edit no longer leaves "Save changes to hole 18" up; "Saving…" instead of "next hole".
- Stableford round: "Your Stableford points" headline instead of net to par.
- Net board wording: "off their own handicap at this round's allowance" (it claimed full handicap).
- Missing space: "playing Stableford this round".

## Bundle Q - found playing the Desert Classic as a player (no SQL) - DEPLOYED 6 Dec 2026 (699e60a)

Full 5-round, 22-point Ryder Cup test (DESERT1), every number hand-checked: strokes, nets, best ball, top-4 net points, 9-hole scramble call, singles, final 12.5-9.5.

- Points math: a casual round counted as 1 point (stored default), so 22 read as 23, "12+ wins", and "1 points remaining" at the end. Set-up rounds now use the worked number, even 0.
- Manage round list showed an individual-net round as "0 pts" - now match points + net points.
- No stacked takeovers: the awards reveal and the vote wait for birdie popups and the round guide; birdies don't pop over a vote. An earlier round's awards no longer interrupt you mid-round - they wait until your card is in.
- Birdie popups clear themselves after a few seconds (aces, eagles, snowmen still wait for a tap).
- Vote asked twice: confirming your card no longer reopens a vote you already sent; the button reads "Confirm your card" once you've voted.
- Organizer banner when every card in a live round is in: "Finish it" right there (rounds don't close on their own without the round clock).
- Scramble: "2 still to score" (sides, not people); no per-player "true net" board (it put a 28 at -18); "Matches" header instead of "Best ball"; gross games drop the stroke-dot and "net" lines.
- Callouts: double-bogey streak posts once, not every hole; a match levelled on the last hole "halves the match" (was "start again"); "wins it on 18"; "leads" grammar.
- Award lines: no "Jake M.." double periods.
- Wrapped / Overview MVP left out individual-net points (Chris 4.5 instead of 5.5).
- Stroke lists: "one on every hole, plus a 2nd on 1, 3" instead of 18 numbers.
- Copy: "retains" only when someone is defending the trophy (else "11 each is a tie"); singles no longer says the match "ends" early; "Rebuild awards"; "1 pt"; "Net points" instead of "0 matches out"; "Cards in" on a final round; review shows a game's explanation once, not per tee time.

Still open from this test: name-only test players can't confirm their own card (test-only); Round 4 (scramble) has no Wrapped slide since team-ball rounds give no score awards.

## Bundle P - full-event fixes (bundleP.sql first) - DEPLOYED 6 Dec 2026 (43d04d2)

Built 6 Dec 2026 from a full three-round trip run in the browser (Deep Test
Cup: create, courses, 4 v 3 teams, best ball + skins, scramble, singles
Nassau + presses + individual net, finish, end, Wrapped). Every score,
match, skin and press was checked by hand against the app.

- Database (also in seed_all_tests.sql): round formats rule allowed only the
  old formats (alternate shot / Stableford / shamble couldn't save); the
  series/result columns from bundle4 were never added (profiles and the
  end-of-trip result were failing). bundleP.sql adds trips.is_test.
- Awards: scramble / alternate-shot team scores no longer feed individual
  awards, leaderboard net, best round, biggest mover or profile stats.
  Medalist / Wooden Spoon ties go to countback and say so.
- Feed: pairs credited in scramble posts; singular/plural fixed ("takes");
  no double full stops after initials.
- Setup: Create saves the typed tee set; checklist refreshes itself and names
  exactly what a course needs; no browser confirm on Build groups; can't
  start a round with nobody placed; one tee set shows as picked; singles
  rebuilt by handicap (was list order - a 4 v a 22); 2 v 1 explained in the
  review and the round's How it works; Open spots jump to the invite box.
- Round screen: hole card straight under your match; organizer group switch
  opens that group's next hole; tally stops where the match ended.
- Finish: sticky "Finishing..." with spinner; finish-line prompt on Home and
  in the checklist; "All points played" / no negative remaining; Final
  wording instead of projected; See the Wrapped goes straight to Wrapped;
  Wrapped includes the score awards for every round.
- Test mode (TJ's two accounts, TEST_MODE_EMAILS overrides): add a player by
  name in Manage > Players; marks the trip is_test (out of all stats).
- Smaller: Clubhouse opens on Feed; Standings podium/awards wait for data;
  organizer banner hidden while a round is live; Home empty boxes hidden;
  members' tab title; branded 404; profile Finished / Coming up; share link
  not duplicated; Nassau wording; plural strokes sentences; typos.

## Bundle O - smooth and fast (no SQL) - DEPLOYED

Built 29 Nov 2026, on top of N.

- Guides take turns: tip cards no longer show under the tab tour (they read
  the wrong storage); the round's How it works waits for the tour and any
  takeover, and the tournament rundown and round sheet never stack. Arriving
  mid-round on a hole-by-hole trip shows only the round sheet.
- "Replay the app tour" in Trip > Rules; the tour's skip box says so.
- Live sync is scoped to your tournament: trip-sync (11 tables), live scores
  (hole_scores / hole_picks) and snowmen used to listen to the whole
  database, so any score anywhere reloaded every open phone.
- Home's match line reads from your side for every style: shots ahead/behind
  for stroke play, overall plus Front/Back legs for Nassau, Won/Lost when
  finished (src/features/trip/scoring/myMatch.ts, tests/my-match.test.ts).
- Home before any round starts hides the empty This Round, Tournament Race,
  Highlights and Awards boxes.
- Images: 22 mascot, draw and course images re-compressed in place
  (15 MB -> 2.2 MB, same file names).

## Bundle N - ready to play (no SQL) - DEPLOYED 29 Nov 2026 (f860a30)

Built 29 Nov 2026, on top of M.

- "Ready to tee off?" checklist at the top of Manage: players and
  handicaps, teams, course data, and each round - every line says what's
  missing and jumps to the tab that fixes it. Same readiness check as the
  server (src/features/trip/readiness.ts).
- Server readiness fixed: basic (totals) tournaments no longer need hole data
  to open a round, and every match group (not just the round's format) must
  have its matchups; net-only players and field games are skipped.
- Organizer banner: not ready -> exactly what's missing + "Fix it in Manage";
  ready -> when scoring opens by itself (no more nudging a manual start).
- "Your round" on Home before tee-off: tee time, group, match, game in plain
  words, bonus games, your strokes, when scoring opens, How it works.
- Link previews: branded og.png, site title/description; join links show
  "Join <tournament> on TourneyBirdie"; the live link shows the tournament.
- Feed callouts for skins (won / big carry), Nassau legs settled and presses,
  posted once - never again when an old hole is fixed. Nassau lead changes
  now post like match play.
- First-visit hint on the live round describes auto-save and stroke dots.
- Tour has a "Your checklist" step; guide mentions the checklist.

## Bundle M - front page, guides, scoring checks (no SQL) - DEPLOYED 29 Nov

Built 29 Nov 2026, on top of L. error_log was clean.

- Scoring: 7 new invariant tests over thousands of random rounds of every
  format and setting (points in play vs handed out, settled, labels, strokes,
  partner rule, skins accounting, determinism). Found and fixed: skins worth
  a point each counted skins that could no longer be won as "in play".
- Stableford is a field game everywhere (draw shape, Match Center, setup
  defaults); Stableford gets a Pick up button even with no max score.
- Front page rebuilt: accurate claims only - 9 games, official handicaps,
  live scorecard mock, games grid, handicaps explainer, real award names,
  Clubhouse (live, not "coming soon"), profiles, live link, Free vs Pro, FAQ.
  Checked at phone and desktop widths.
- Pro feature list adds "Every game format"; About page updated.
- Tours: player tour hands off to "How this tournament works"; copy says
  Manage (not Admin) everywhere; course and profile mentions refreshed.
- Trip guide adapts to basic (totals) tournaments.
- Setup review notes Nassau presses; bonus skins warns when 1 point per skin.
- Create: Stableford and shamble only offered with Pro.

## Bundle L - scoring gaps, shamble, presses, profiles - DEPLOYED 29 Nov

Built 29 Nov 2026, on top of K.

- Tee-specific stroke index: a tee set can rank the holes differently
  (course_tees.stroke_index). Strokes for anyone on that tee follow it; the
  scorecard shows that tee's index. Editor under each tee set in Courses.
- Basic (totals) scoring uses the engine's handicap maths: each player's own
  tees, their tee time's allowance, locked handicaps, nine holes halved.
  Best ball on totals resolves itself (the pair's better net total) instead
  of needing an organizer's call; a side entering one total gets a team
  handicap (scramble split, alternate shot 50% combined, best ball the
  average of the pair). Rounds finished before 29 Nov 2026 keep the maths
  they were scored with (the 2026 trip).
- Matchup draws (auto-balance and the fairness chips) use playing handicaps
  from the same maths.
- Shamble (best drive, then own ball, better net counts; best ball
  allowances; optional drive rule).
- Nassau automatic presses (round_segments.presses): 2 down in the newest
  bet starts a new one to the end of that nine, worth a leg.
- Profiles: /profile shows "Your golf"; /u/[id] shows anyone's - record,
  win %, points, trophies, scoring (average, best, net best, score mix, par
  3/4/5, birdies per 18, aces, snowmen, skins), best partner, nemesis,
  favorite opponent, head to head (with "You v them"), awards shelf, every
  tournament and recent rounds. Visible to the person, friends and anyone
  who's shared a tournament with them; everyone else sees name and avatar
  only. Server-computed (/api/profile/[id]) with that check first. Friend
  requests from the profile; friends list and trip player cards link to it.

Still open after L: Wolf, Vegas, Bingo Bango Bongo.

## Bundle K - round setup in four steps, guides, new formats - DEPLOYED 29 Nov

Shipped 29 Nov 2026, on top of J (deployed the same day as the catch-up).

- Rounds tab: each round is four folding steps with green ticks -
  1 When and where, 2 The game, 3 Groups and matchups, 4 Review and start.
  The game is set once for everyone (stored on rounds.game) or per tee time;
  "Copy" reuses another round's game and bonus games. Step 3 builds tee times
  and handicap-paired matchups in one tap, with a choice for a lone extra
  player (join the last group, or net only in their own tee time -
  rounds.net_only). Fun draws stay one tap away. Changing points keeps match
  points in step without rebuilding the draw.
- Bonus games per round (rounds.side_games): individual net, Stableford,
  skins (one pot or per tee time, carry-over, points none or 1 per skin).
- New formats: Stableford (field game, 95%), alternate shot (one ball per
  pair, 50% of the pair's combined handicap, tee-off order picked on hole 1),
  Nassau (a scoring style for any match game: front, back, overall, a third
  of the points each). All in the one engine with tests (111 total).
- Guides: player "How this tournament works" sheet (auto on first visit,
  and from Trip > Rules); organizer guide on every Manage tab; setup tour
  rewritten for the four steps and Scoring; per-round How it works lists
  bonus games.
- Create: trip templates (Ryder Cup weekend, Points race, Just play) and the
  new formats in the round picker.
- The "Rebuild matches from one format" box is gone (step 3 replaces it).

Not in K: shamble, Nassau presses, Wolf / Vegas / Bingo Bango Bongo / Sixes,
per-tee stroke index, best-ball handicaps in basic mode, draw balancing on
the new maths.

## Bundle J - one scoring engine - DEPLOYED 29 Nov (catch-up)

Shipped 29 Nov 2026. Cumulative: contains H2, I and I2.

- ONE engine (`src/features/trip/scoring/engine.ts`) now drives the scorecard,
  live leaderboard, match pages, watch link, awards and round close. The two
  old handicap maths that disagreed are retired (kept only for rounds closed
  before J, e.g. MCK2026, which are never recalculated).
- Handicaps: course handicap rounds to nearest (was round-down), per-player
  tees, plus handicaps. Match strokes come off the lowest in the MATCH, not the
  tee-time group. Field games use their own.
- Official allowances by default and always visible to the organizer
  (singles match 100, stroke 95, best ball 90/85, net 95, scramble team split),
  any custom % allowed. Handicaps stay free.
- Match play or stroke play for singles, best ball and scramble.
- Best ball partner rule (each partner counts at least N holes; team picks
  whose score with a needs strip, app locks it when forced). Scramble drive
  rule. Saved in the new `hole_picks` table, live.
- Max score per tournament: double par (default), net double bogey or none,
  with a Pick up button on the card.
- Net games: points to the top half of those playing (override possible).
- Results are recorded when a round closes (rounds.points_a/b, match labels
  like 'Won 4&3', round_results) and handicaps lock at tee-off.
- New: Manage > Scoring tab (max score, points race, win/retain auto),
  per-tee-time game editor with plain-English preview, Quick setup and Review
  on Rounds, per-player tees, 'How it works' popup per round, hole-by-hole
  match page, dynamic Rules > Formats.
- Scorecard: auto-advance after the last score (tap to hold), 'Save hole N'.

Not in J (next formats wave, after the test pass): trip templates on Create,
the full four-step round screen redesign, best-ball handicaps in basic
(no hole-by-hole) mode, matchup draw balancing on the new maths, per-tee
stroke index.

## Bundle I2 - deploy and setup check - DEPLOYED 29 Nov (catch-up)

Replaces Bundle I (contains it, and H2). bundleI2.sql is safe to run even if
bundleI.sql already ran.

- **tourneybirdie.com/setup.** Paste CRON_SECRET, get a live green/red list of
  every job outside the code: Vercel settings, every SQL file, whether the
  cron ran in the last 15 minutes, the AI key and model, and Stripe (mode,
  all three prices and their type, the webhook endpoint and its 4 events,
  the customer portal). Shows yes/no and labels only, never a key. The cron
  now leaves a heartbeat in `system_status` for it.
- **Boss price label** reads "$3.99 today, then $0.99/mo" (joining price +
  first month). Set the joining price to $3.00 for $3.99 on day one.
- **AI model default** is now claude-sonnet-5-5 (was claude-sonnet-5).
- **Back from Stripe:** Profile says "You're a Birdie Boss"; paying for Pro
  straight from Create starts the setup tour on Manage (the finish screen's
  steps were being skipped).
- Test sheet: sections 0, 0B (every outside job, click by click, checked on
  /setup) and 0C; sections 5, 20 and 21 now use real Stripe test checkouts,
  a refund, a TESTCOMP comp code, the billing portal and a cancellation.

## Bundle I - before the big test - DEPLOYED 29 Nov (catch-up)

Includes everything in Bundle H2 (never pushed), so H2 is not deployed
separately.

- **Net-score tiebreak.** Level net scores split on the back nine, then last
  6, last 3, last hole (net, per hole). A true dead heat across the cut shares
  the point (two tied for the last point get 0.5 each). The server's final
  points and the live board use the same code, so they can't disagree.
- **"In the points" on the live board.** Net-score rounds shade the scoring
  places green, draw a dashed "Points cut" line, and note "split on
  countback". The board now uses the shared engine maths instead of its own.
  Points counted = half the whole field (or the override), same as the
  Rules screen - previously the server used half of the finished cards.
- **Feed unread badge.** The Feed tab gets its own count. The Chat badge was
  also counting automatic moments and Feed comments - fixed. Moments only tick
  the badge (no pop-up banner mid-round); a comment under a moment pops the
  banner and opens the Feed.
- **Payments finished (still off).** Birdie Boss can be "$3.99, then
  $0.99/mo": a one-time joining price added to the first subscription
  invoice (STRIPE_PRICE_BOSS_SETUP, optional). One Stripe customer per person,
  reused on every checkout. Profile > Membership now lists purchases (paid,
  free preview, comped, refunded) and, once billing is live, "Manage billing
  and receipts" opens Stripe's own page (card, receipts, cancel). A full
  refund in Stripe takes Pro back off that tournament automatically.
- **Crash reports.** Any screen crash shows a friendly "went in the water"
  page with Try again, and the crash is written to `error_log`. Unhandled
  errors, cron step failures, round-close failures and Stripe webhook failures
  go there too. Reports older than 30 days are tidied by the cron.
- **Live link for people at home.** Manage > Basics > "Live link for people at
  home" (off by default). On = a read-only page at /watch/<code>: team points
  banked, the current round's matches and net-to-par board, refreshing every
  30 seconds. No sign-in, no chat, photos, emails or handicaps. Switching off
  kills the link; switching on again makes a new one.
- **Basic scoring waits for the save.** Entering a 9/18 score for someone else
  used to send them "your score is in" even if the save failed. Now the push
  only goes after the save lands, and a failed save shows a red message.
- **Branded auth emails.** supabase/email-templates/ has HTML for confirm
  signup, reset password, magic link, change email and invite.
- **README rewritten.**

Not done in this bundle: the full query-vs-mapper audit (still in
Engineering debt).

## Bundle H - fixes found writing and checking the full test pass - DEPLOYED 29 Nov (catch-up)

No SQL.

- **Award stats in whole shots.** With an even number of players the field's
  middle lands on a half, so Sandbagger and No-Show read "20.5 shots better
  than the field". Now whole shots.
- **The Pro tab still said locked after upgrading** until you reloaded - the
  settings loaded once and never again. It now refreshes on upgrade.
- **Finish round on the Schedule** listed every player as "Haven't entered a
  full score yet" on hole-by-hole trips (it counted published totals, which
  only exist once a round closes), and let you finish anyway. It now counts
  the holes actually entered, and blocks finishing until every card is full -
  the same rule as Manage.
- **No way into Manage from inside a tournament.** The "Manage My Tournament"
  button lived on the old Locker screen, which folded into the Trip tab in
  Bundle 2 - the button didn't come along, so organizers had to back out to
  Home. It's back at the top of the Trip tab.
- **The card-confirm screen mixed "confirm" and "sign"** ("Sign the card",
  "Signing locks your scores") and said the vote opens once the whole group
  has confirmed - it opens as soon as you do. All "confirm" now, and accurate.
- **The create flow's finish screen** said "start Round 1 on the course" -
  rounds open by themselves now. Reworded.
- **Notification history is back.** The August notification centre was lost
  when Bundle 1 rebuilt notifications: the server kept recording everything,
  but no screen showed it. Profile, Notifications now has "Recent" - what you
  were sent, newest first, unread marked, "Mark all as read", tap to go there,
  and "held until quiet hours end" on anything waiting for morning.
- 1 more test, 80 total.

## Bundle G - rounds that run themselves for everyone, setup tour, Feed edits

No SQL.

- **BIG FIX - rounds had no real date.** Nothing in the app set a round's
  calendar date: Manage had a free-text "Date" label ("Sept 14") and the create
  flow left it blank. The round engine skips any round without a real date, so
  for every tournament not set up by hand in SQL, scoring never opened itself,
  nobody got the night-before or tee warnings, rounds never closed themselves
  and no awards went out. Now:
  - Manage, Rounds: a real date picker, with a warning on any round without one.
  - New rounds default to the day after the last one.
  - The create flow gives each round a date: day 1, day 2... of the trip, editable.
- **BIG FIX - every tournament ran on US Eastern time.** The time zone was
  never set, so a trip in California would open scoring and send tee warnings
  three hours early. New tournaments take it from the state you enter (or your
  phone); Manage, Basics has a time zone setting.
- **Buying Pro switches on hole-by-hole scoring** - the main thing Pro buys -
  as long as no round has started yet.
- **The organizer setup tour was broken.** Manage opens on Basics but the tour
  pointed at the Players tab and couldn't switch, so every step searched and
  gave up. Rewritten: it walks the Manage tabs in setup order (players, teams,
  courses, rounds), switching as it goes, and explains that rounds now run
  themselves. "Show me around" at the bottom of Manage replays it.
- **Player tour fix:** it said confirming your card "is what posts your
  points" - untrue since rounds close themselves.
- **Create flow matches Manage:** says Manage (not Admin), tells you to add
  each hole's par and stroke index after creating (live scoring needs them),
  and that matchups are drawn in Manage once players are in.
- **Feed comments can be edited and deleted**, like chat. The Feed also stops
  reloading for every comment in every other tournament.
- Fixed a type error in a Bundle F test (build and deploy were unaffected).
- 2 more tests, 79 total.

## Bundle F - payments (needs bundleF_billing.sql first)

Built to take real money; ships in free preview until the Stripe keys go in.

- **Stripe Checkout for Pro (per tournament, organizers buy it) and Birdie
  Boss (per person).** Prices live in Stripe - the app reads them, and
  whether each is one-off or monthly, from the Price itself. Change a price in
  Stripe, no deploy.
- **Free preview until switched on.** Needs BILLING_MODE=live AND all four
  Stripe values in Vercel; anything less stays free, so a half-set-up deploy
  can never charge without being able to deliver.
- **Granted twice-safely:** on the page Stripe returns to (instant) and by the
  webhook (if they close the tab). The session id is unique, so the second
  changes nothing. A cancelled Boss subscription takes Boss away unless they
  also have it another way.
- **Promo codes on at checkout** - a 100% code comps a trip without a card.
- **The app can no longer switch Pro or Boss on itself.** It used to write the
  flags from the browser, so anyone could make their own tournament Pro. The
  database now quietly ignores those changes from signed-in users; the server
  and the SQL editor still can. Existing Pro trips and Bosses are recorded as
  comps in the new purchases table.
- **Fixed:** picking a premium bird and tapping upgrade saved the bird before
  any payment - with checkout that would have been a free premium bird. It now
  waits for the upgrade to actually land.
- **Honest pitches:** "Ad-free" removed from Birdie Boss (there are no ads);
  the Boss perks are one list; every upgrade button shows the real price, or
  "Free while in preview".
- 5 more tests, 77 total: the webhook signature (wrong secret, tampered,
  replayed), live-only-when-complete, Stripe encoding, price labels, and
  return links that can't leave the app.

To switch on: see "Turning on payments" below.

### Turning on payments

Kept off for now. When you are ready (Stripe takes a cut per payment; no
monthly fee):

1. Stripe dashboard (start in Test mode), Product catalog:
   - "TourneyBirdie Pro" with a One-off price. Copy its price id (price_...).
   - "Birdie Boss" with a Recurring monthly price of $0.99. Copy its id.
   - On the same Birdie Boss product, Add another price: One-off, $3.99,
     description "Joining fee". Copy its id.
2. Developers > API keys: copy the Secret key (sk_...).
3. Developers > Webhooks > Add endpoint:
   https://www.tourneybirdie.com/api/billing/webhook with events
   checkout.session.completed, checkout.session.async_payment_succeeded,
   customer.subscription.deleted, charge.refunded. Copy the Signing secret
   (whsec_...).
4. Settings > Billing > Customer portal: click Activate. Tick "Customers can
   cancel subscriptions" and "Customers can update payment methods". Save.
5. Vercel > Settings > Environment Variables: STRIPE_SECRET_KEY,
   STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO, STRIPE_PRICE_BOSS (the $0.99
   monthly one), STRIPE_PRICE_BOSS_SETUP (the $3.99 one-off), and
   BILLING_MODE = live. Then Deployments > latest > Redeploy.
6. Test with card 4242 4242 4242 4242, any future date, any CVC. Then repeat
   1-5 with Live mode keys.
7. To comp a group: Product catalog > Coupons, 100% off, then add a
   promotion code (e.g. DEC2026).
8. Refunds: refunding a Pro payment in full in Stripe switches Pro off that
   tournament by itself. To end someone's Boss, cancel their subscription in
   Stripe; Boss goes when the subscription ends.

## Bundle E - polish (needs bundleE_polish.sql first)

- **One Pro feature list.** The create intro, the create finish screen, the
  upgrade screen and Settings each had their own list and had drifted - two
  "More to come - coming soon" placeholder bullets, and awards still sold as
  "vote for Three-Putt king". All four now read from one list
  (src/features/pro/proFeatures.ts) with the new awards description.
- **Removed "Coming soon" promises:** the Settings block (Season series has
  shipped; the rest isn't planned), and "Pro tournaments (coming soon)" in the
  create flow - custom photos already work on Pro.
- **Removed the fake avatar paywall** ("Upgrade - $4.99/mo", ad-free, private
  tournaments). It was unreachable but listed features that don't exist.
- **Chat: edit and delete.** Tap the dots on your own message to edit or
  delete it; organizers can delete anyone's. Edits show "(edited)". A delete
  wipes the text on the server, not just on screen. Updates live for
  everyone. Chat tab only - Feed comments not yet.
- **Hand a tournament to a new owner.** Manage, then Make owner on an admin's
  card. The old owner stays an admin. This also unblocks deleting your account
  if you own a tournament.

## Bundle D3 - the reveal and the vote

No SQL. Pro tournaments only, like all awards.

- **The vote is one screen.** Four quick calls - Shot of the Day, Dumbest
  Decision, First Beer, The Sundial - the things the scores can't see.
  Everything the scores CAN see is awarded outright. Where your group's scores
  saw something (a birdie on a hard hole, a triple or worse) the pick is
  pre-filled, so Send it untouched is a full vote. Your own group is listed
  first. Voting for yourself is allowed.
- **Retired from the ballot:** Shortest Drive, Three-Putt, Sandman. Older trips
  still show them in Wrapped.
- **The reveal is one at a time.** Title first ("and it goes to..."), tap for
  the winner, the line and the stat. The group's votes go first, then the
  awards the scores proved, smallest to biggest - the headliner lands last.
- **Waits for the AI, but not long:** after an automatic close the reveal
  holds up to 12 minutes for the polished lines, then shows what it has.
- **"See the awards"** on every finished round in the Schedule, to replay the
  reveal. Organizers also get **Rebuild** (from the current scores).
- **The "awards are in" push** now goes out for rounds with awards from the
  scores, not only rounds with votes. Pro only, and never for a rebuilt
  round more than a day old.
- **Bug fixed - Finish round on the Schedule screen** still just stamped the
  round finished, skipping results, totals and awards (the September bug,
  fixed on the Manage screen but not here). Every Finish button now runs the
  full close.
- **Bug fixed - reopen, then finish again, did nothing.** The "close once"
  lock remembered the first close, so the round stayed open forever while the
  screen said finished. Each close now gets its own lock. Same for the AI
  pass, so re-closed rounds get freshly polished lines.
- 3 more tests, 72 total.

Still to come for awards: the trip-level awards at the end (MVP is already in
Wrapped), and voting results in Wrapped using the new reveal style.

## Bundle D2 - awards are made and saved when a round closes

Still nothing new on screen - D3 shows them. Needs bundleD2_awards.sql first.

- **On close:** every hole-by-hole round works out its awards and saves them
  (new tables round_awards and round_award_facts). Hand-written lines, no AI,
  under a second - it can never hold a round open.
- **Then the AI polishes the wording:** one call per round, Pro tournaments
  only. Runs straight after a manual Finish round, or on the next cron tick
  for automatic closes (one round per tick, tried once, never retried).
- **Every AI line is checked:** it must name the winners exactly, may only
  use numbers that are in the stats, and must be short. Fail any check and
  that award keeps the hand-written line.
- **Rebuild:** organizers can rebuild a finished round's awards (up to 5 times
  per round) - for rounds that closed before awards existed, or after a score
  fix. Endpoint: /api/rounds/awards. D3 adds the button.
- **One story per person:** Wooden Spoon and No-Show can no longer both go to
  the same person in a round (same joke twice), nor Medalist and Sandbagger.
  Frees a slot for the funnier detail.
- Spunky rewrite (D1b): 131 lines, tone turned up, vote questions reworded.
- 5 more tests, 69 total.

## Bundle D1 - the awards brain (not wired up yet)

Changes nothing users can see. The engine that decides the awards, built and
tested on its own before it is connected to the app.

- **Detectors** read what actually happened from the hole scores: snowmen, the
  worst hole, birdies and eagles, par runs, double runs, front versus back,
  shots wasted, and each match's comeback, underdog and when it was decided.
  Pure maths - the AI never works out a number.
- **The inventory**: 18 moments, 83 hand-written lines. Each moment has lines
  for different situations - a repeat winner, the final round, their team
  leading or behind or the trip decided, and low, mid or high handicap. The
  most specific line wins.
- **Selection**: 3 to 7 awards a round, one per moment, at most two per
  person, and a repeat only wins again if it is genuinely worse.
- Fixed while testing: one bad hole could pay out twice (Santa's Helper and
  The Big Number). The Big Number now only covers blowups that aren't
  already snowmen.
- 7 more tests, 64 total.

## Bundle C - the card

- **One definition of a player's card:** not started, in progress, complete,
  confirmed. It was worked out separately in the engine, the confirm screen
  and score entry - the thing that stalled every round of the 2026 trip.
- **Fixed: the engine counted score ROWS, not holes.** A duplicate row could
  mark a card complete early and publish a total. It now counts distinct holes
  in play, so a stray hole or duplicate cannot inflate a total either.
- **Back-nine rounds handled properly** - only holes 10-18 count.
- **Voting now lasts exactly as long as the round.** It used to shut 7 hours
  after the FIRST score while the round closed 3 hours after the LAST, so
  either could end first. Engine-managed rounds now close voting only when the
  round is final. Older rounds keep the 7 hour safety net.
- Last "signs off" wording on the confirm screen reworded.
- 7 more tests, 57 total.

## Bundle B - everyone gets a bird

- **The bird picker now appears on first login wherever you land.** It used to
  run only on the Home page, and an invite link sends a new player straight
  into the tournament - so most players on the 2026 trip never picked a bird.
  That likely explains the survey saying nobody noticed anyone's avatar.
- **It returns you to where you were heading.** An invited player signs up,
  picks their bird, nameplate and frame, and lands in the tournament ready to
  join - not on Home with the invite lost.
- One check instead of two: Home's own copy is gone.
- Sign-up form unchanged, by decision - every field is still asked up front.
- The landing page rewrite moves to the END, once the app is final, so it can
  use real screenshots. Image slots will be marked pending.

## Bundle A - foundations

Invisible to users. Makes every later change safer.

- **One answer for where a round is.** The life of a round was worked out in
  seven separate places that disagreed - most importantly getRoundStatus(),
  which counted PUBLISHED scores and ignored the round's own start and finish.
  On a hole-by-hole round totals only publish at close, so a finished round
  read as unfinished: that is why the Nest showed "Next round: Thursday" on
  Friday. New roundPhase.ts - upcoming, live, final - read from the round's own
  timestamps, used by the Nest, the app shell, score entry, matches and the
  dashboard. getRoundStatus() is removed so nothing can reach for it again.
- **The organizer's round pointer can no longer point at a finished round.**
  It still wins between rounds, so you can point ahead to Saturday.
- **The dashboard's trip status** now comes from the rounds themselves, so a
  finished hole-by-hole trip stops reading "in progress".
- **Fixed: the live table in score entry still used group-relative strokes on
  net-score rounds** - the exact bug fixed everywhere else after 2026, which
  survived here because this table did its own maths. The Round screen showed
  correct numbers in the match card and wrong ones directly beneath.
- **One handicap.** It lived in players AND trip_members, synced by a second
  write whose failure was ignored. players.handicap_index (what scoring uses)
  is the truth; the database now keeps the other copy in step itself.
- **Removed seven dead files** nothing referenced: GuidedTour, VotingGate,
  PasswordGate, ProUpgradeAdmin, ChevronButton, FlairCard, ClickableRow.
- 7 more tests, 49 total.

Known, not changed: voting still concludes 7 hours after a round's first score
as a fallback. The engine normally closes a round long before that, so it
rarely matters - worth folding into roundPhase when the card state is named
(Bundle C).

## Bundle 4 - the Series

- **A Series sits above Trips.** "McKannay Invitational" owns MCK2026 and
  whatever comes next. People are linked by ACCOUNT, so the same person carries
  across years even though their player row is new each trip. Teams deliberately
  do not carry: career records belong to people, team history to trips.
- **Visible, not plumbing.** A series card on the dashboard opens a page with
  the trophy and its current holder, an all-time table (trips, matches won,
  points, best round, trophies) and head-to-head between any two players across
  every year, plus an archive of every trip.
- **Each trip records its own final result** when the last round closes -
  points for each side, the winner, and when it finished. Stored rather than
  re-derived, because the 2026 result cannot be rebuilt from matches alone:
  Saturday was scored on net across the field, so recomputing would say 4-6
  when the real answer was 6-9.
- **The engine computes that result from both sources** - match points, and
  net-score rounds where the best N in the field each take a point - reusing
  the same scoring maths the live screens use.
- **MCK2026 migrated in** as trip 1, with its real result: Team Dietz 9-6.
- 7 more tests (42 total) covering career records, trophies across changing
  team letters, unresolved matches counting for nobody, and head-to-head only
  counting opponents rather than partners.

## Bundle 3 - getting in

- **Password reset.** Did not exist - someone who forgot theirs had no way back
  in. "Forgot your password?" on sign-in emails a link to a new reset page,
  which handles every form the link can arrive in and says plainly if it has
  expired or was opened on a different device.
- **Invite links survive sign-up.** A new player following an invite used to
  confirm their email and land on an empty dashboard with the tournament lost.
  The destination is now carried through sign-up AND the confirmation email.
- **Your golf** on the profile: nickname, favourite golfer, home course, best
  round, holes in one, birthday. All optional - they feed the awards later.
- **Tutorial rewritten for the four-tab layout**, in three layers: a welcome on
  first login, a short tour of the four tabs the first time you open a
  tournament, and a one-line hint the first time you open each screen. The old
  tour pointed at tabs that no longer exist, and the nav never carried the
  anchors it was trying to spotlight. Everyone sees the new tour once.
- **Join screen** reworded: "Ask to join", and it says the handicap comes after
  approval.
- Awards left as they are, by decision - to be expanded properly later.
- **Fixed: Standings crashed with "This page couldn't load"** (Bundle 2 bug).
  Every live screen opened a Supabase subscription with the same fixed name.
  Asking for a name that already exists returns the one already running, and
  adding a listener to that throws. Standings shows three live screens at once,
  so the second one crashed the page; expanding Full scorecard on the Round
  screen would have done the same. Now ONE shared live round feeds every
  screen - one fetch, one subscription - with a unique name and a guard so a
  realtime failure can never take a page down again.

**Needs TJ:** Supabase redirect URLs must allow /reset-password, and custom
SMTP (Resend) to lift the few-an-hour email cap.

## Bundle 2 - the screens

- **Four tabs, down from five:** Home, Standings, Trip, Clubhouse. The first tab
  changes what it IS: "Home" between rounds, "Round" (with the Tee It Up bird)
  while one is live. The nav never changes shape.
- **Round screen while a round is live.** One screen instead of five, in the
  order a golfer asks: your match state big at the top (2 up / 1 down / all
  square) with a per-hole won-lost-halved strip, then this hole and score
  entry, then collapsed rows for team points, all matches and the full
  scorecard. The survey's loudest complaint was not seeing the match score.
- **Full scorecard view**, the whole card at once, with holes where each player
  gets a shot shaded - "I didn't notice he was stroking for five holes".
- **Standings** shows team score and the individual leaderboard together, with
  every match below. Replaces the six Pecking Order sub-tabs.
- **Trip tab** holds the browsing people do off the course: schedule with every
  group, teams, players, rules. Locker dissolved into it.
- **Player and match detail open as sheets** over the current screen and
  dismiss back to where you were, instead of navigating away. Every existing
  "open this player" in the app became a sheet automatically.
- **Past scorecards** - Locker was the only way back into a closed round's card,
  which is how an organizer fixes one. That now lives on Home between rounds.
- Known: the guided tour still describes the old layout. Rewritten in Bundle 3.

## Bundle 1 - the engine (deployed after the 2026 trip)

The tournament now moves itself through the day. Everything below was done by
hand in SQL during the McKannay Invitational.

- **The server can close a round.** The score lock only trusted logged-in
  organizers, so the automatic jobs and the SQL Editor were blocked - every
  "Ask an organizer to change a score" error from Saturday. It now trusts the
  server itself.
- **Closing a round does the whole job.** Resolves every match from the hole
  scores (matches made outside the draw tool never resolved before, so points
  silently never posted), publishes every complete card's total (180 holes
  counted for nothing on Saturday because only signing published a total),
  confirms outstanding cards, and points the tournament at the next round.
- **The manual Finish round button runs the same close.** It used to just stamp
  the round finished and skip all of the above.
- **Scoring opens on its own** 30 minutes before the first tee, if the round is
  ready. The organizer is told. If it is not ready, it holds and says exactly
  what is missing instead of silently doing nothing.
- **Readiness is checked per round** 12 hours out and again at 3, so a missing
  matchup is caught the night before rather than on the first tee.
- **Rounds close on their own** 3 hours after the last score or 9pm local,
  whichever is first, with one reminder 30 minutes before.
- **New notifications:** night before, per-group 30-minute tee warning (one per
  tee time), your round is in, 30 minutes before close, round final, and
  organizer notices for opened / held / not ready / closed.
- **Quiet hours hold instead of drop.** Every notification is written down; one
  generated at 2am now waits for morning. Tee warnings, scoring opening and
  score changes bypass quiet hours.
- **Trips carry a time zone**, so "7:30 AM" means the right instant - tested
  across the daylight-saving change the December trip will cross.
- **Signing is reworded as confirm and vote** - it is the way into the awards,
  not a certification chore.
- The old `notifications-aug24` bundle is superseded and should NOT be deployed.
- 35 tests, up from 21.

**Needs TJ:** cron-job.org must run every 10 minutes, not hourly.

## Found during the 2026 trip - fixed, not yet deployed

- **Net score rounds used group-relative strokes.** allocateForMatch always
  measured everyone off the lowest handicap IN THEIR GROUP, which is right for
  match play but wrong for a field-wide individual net round: a player's result
  depended on who they teed off with. Saturday's standings had to be worked out
  by hand. Now takes a `basis` of "relative" or "full", chosen from the round
  format, with tests using the real Saturday cards as the fixture.

## Found during the 2026 trip - STILL OPEN

- **Matches created outside the app never resolve.** resolveMatch reads
  manual_result for any round with a group_size, and nothing fills it in unless
  the match came through the draw tool. Cost about an hour on Thursday. It
  should fall back to computing the result from the hole scores.
- ~~Net score rounds have no tiebreak~~ - FIXED in Bundle I (countback, then
  a shared point for a true dead heat).
- ~~No top-five marker on a net score round~~ - FIXED in Bundle I (green rows
  and a "Points cut" line on the live board).
- **Stroke indexes came from a web source and were wrong.** Harbour Town's were
  completely different from the physical card and had to be corrected on the
  morning of the round. Course setup should make hole data easy to verify
  against a photographed card.
- **Signing is the hidden gate.** Points do not appear until cards are signed,
  and nothing on the leaderboard says so. Every round this trip needed chasing.

## Still open

- **Step 57**: scoring on two devices in MEMBER1 did not sync - scores entered
  on the phone did not appear on the computer. Not yet investigated.
- **Feed unread count**: the Feed tab has no badge yet. Chat and Photos do.
- **Basic-mode scoring** still pushes without confirming the write landed.
- Tutorials and the create-a-tournament flow still describe the old Manage.

**23 Aug 2026 (fourth bundle)**
- Live scoring now on ALL of it: Pecking Order > Leaders (full table), Pecking
  Order > Score (tentative points, clearly marked), Pecking Order > Matches
  (holes up and thru, deliberately NOT a result), and The Nest.
- Matches shows STATUS, not a winner. A match is not settled until the cards
  are signed, and putting points on the board from a half-played round would
  show numbers that can still move. The Score tab labels its points "if the
  round ended now" for the same reason.
- 3 more tests, 18 total, including one asserting a live match never declares
  a winner.

**23 Aug 2026 (third bundle)**
- LIVE SCORING ON PECKING ORDER AND THE NEST. Both read published totals, which
  on a hole-by-hole round do not exist until a card is signed - so both screens
  were empty for the whole of a round while Tee It Up updated hole by hole.
  A shared `useLiveRound` hook now reads hole scores directly and refreshes on
  realtime. Basic 9/18 trips are untouched: a round there is a single submitted
  number, so there is nothing "during" and the old behaviour stands.
- Three columns everywhere: strokes shot, to par, and net to par after
  handicap. One number was hiding the handicap - two players can card the same
  4 and sit a shot apart.
- 5 more tests covering the live maths, asserting the exact numbers in the test
  document. 15 tests total.

**23 Aug 2026 (second bundle)**
- Snowman is now a full-screen takeover, like an eagle, with its own icon. It
  was chat-level, which is why an 8 looked like nothing happened.


**23 Aug 2026**
- FIRST AUTOMATED TESTS. `npm test`, 10 tests, no new dependency. Confirmed
  they fail when the old dropped-player bug is reintroduced.
- Home no longer hangs on "Loading" offline - it says it cannot reach the
  server instead of spinning forever.
- Signing now tells the awards gate directly instead of relying on a reactive
  effect whose data had not refreshed, which is why the vote never opened.
- "Jump to hole N" button, plus a forward arrow, so you can reach the first
  unscored hole without confirming every hole on the way.
- Re-confirming a hole where nothing changed no longer re-fires its callouts.
  This was the source of duplicate eagle and hole-in-one pushes.
- Snowman clearing nudges the avatars directly, so a dropped realtime socket
  cannot leave a melted snowman on screen.
- Pro upgrade now writes with a select and reports refusal instead of looking
  like it worked. A blocked update matches zero rows and reports no error.
- approveMember now detects a silently refused write rather than telling
  someone they are in when they are not.

**22 Aug 2026 (third bundle)**
- Confirming an already-scored hole did nothing: confirmHole required a draft
  value for every player, and on a hole you scored earlier the draft is empty.
  It now falls back to the saved score, and the button reads "Save changes to
  hole N" so you can tell the two apart.
- Signing wrote only to the database, never to the app's own state, so the
  awards vote never opened and the signed gross never reached the leaderboard.
  Signing now publishes through the trip state as well.
- The organizer group picker only appeared with MORE than one tee time, so on a
  single-group round an organizer could not open a signed card at all.
- On a completed card, signing now sits ABOVE the hole entry, which is folded
  behind "Need to fix a hole?" - previously "Confirm hole 18" was the most
  prominent button on a finished round.
- Two players earning a takeover on the same hole now queue instead of the
  second replacing the first before you have read it.
- SERVICE WORKER now caches the app shell. The app could not previously LAUNCH
  without a signal - the offline score queue only helped if you already had it
  open. Navigations are network-first with a cached fallback and the cache is
  versioned, so a force-quit still lands on fresh code.

**22 Aug 2026 (second bundle)**
- Score entry rebuilt around confirm-then-write. Nothing is saved or announced
  until the whole hole is confirmed, so callouts and pushes fire exactly once
  and only for scores the person meant.
- Score buttons are now par-relative: the stroke number large, the golf term
  ("Par", "Bogey", "Double") small underneath, generated from the par of the
  hole being played. Anything worse than a triple reads "+4", "+5" rather than
  spelling out "quadruple bogey".
- The hole strip is a progress bar rather than tappable navigation - holes are
  played in order, which also stops scoring hole 2 before hole 1.
- Test document numbers were WRONG, not the app: hole-by-hole uses relative
  strokes off the low player (allocateForMatch), not the full course handicap
  (courseHandicap). Two handicap implementations that disagree - a strong
  argument for the unit tests at the top of the debt list.

**22 Aug 2026**
- Captains no longer wiped by the team draft (setPlayerTeam was clearing the
  star for every player it wrote, including the two captains).
- Teams unlock again once a round finishes - "live" now means started AND not
  finished, so any played round used to lock teams permanently.
- Hole-by-hole no longer hangs on "Loading the card" offline: the load is
  wrapped, only the first load blocks the screen, and a clear message replaces
  the spinner if the round was never opened online.
- Handicaps editable directly on Teams & Captains, so players with no account
  (seeded or manually added) can finally be given one.
- Move and error messages float above the page instead of rendering at the
  bottom of a long tab where nobody sees them.
- Field group board: time and gap controls moved above the group list, team
  colour rings on each player.
- Empty tee times now show as an amber card on the matchup board instead of
  silently disappearing.
- Banner heading shortened to stop it overflowing.

**21 Aug 2026**
- Special Access artwork for Wade (`Hawk_Dangerous11`) and Colum
  (`Osprey_LuckyRead`): logo badges and cards built to match the existing set
  exactly (384x384 and 440x577 RGBA webp, parchment circle, dark and gold
  rings). Both now render instead of showing a broken image.

**17 Aug 2026**
- Captaincy clears when a player moves teams, so two captains can no longer
  end up on one side.
- Finish round warns when players still have no score, naming how many.
- Reopen round warns when the round is complete and cards are signed.
- Avatar images fall back to the emoji when the artwork is missing.
- Deleted `computeMatches` - the dead pairing function that dropped players.

**16 Aug 2026**
- Matchup draws rebuilt around tee times: all players dealt exactly once, in
  the format their group actually plays. Verified across all six methods.
- Wheel labels realigned (they were a quarter turn from their own segment).
- House rules: preset catalog with yes/no/discretion, custom rules, fully Pro.
- Offline scoring queue with sync on reconnect.
- Score locks enforced by Postgres triggers, not just the UI.
- Rate limiting on the AI photo endpoints, per course.
- Account deletion and data export.
- Champion takeover, Captain's Draft for teams, field-round group draws.
- Accessibility: gold-on-white contrast fixed at the token level, focus rings,
  tap targets, reduce-motion support.

---

## Confirm-before-effects audit (22 Aug)

TJ's finding: the app fired callouts, pushes and leaderboard updates the moment
a score was typed, before the write was confirmed. A mistyped 1 sent a
hole-in-one push that could not be recalled, and correcting the score left the
leaderboard showing the old one. Every place with the same shape:

- **Hole-by-hole scoring** - FIXED 22 Aug. Scores are held locally until the
  whole hole is confirmed, then written, then the effects run once.
- **Basic-mode scoring (AddScoreScreen)** - STILL OPEN. `upsertScore` in
  TripStateContext is typed `(score) => void`: it cannot report failure, so the
  "an organizer updated your score" push goes out whether or not the write
  landed. Fixing it means making that function return a result, which touches
  every caller.
- **Approve member / promote to admin** (manage/[code]) - STILL OPEN, minor.
  `approveMember` and `setMemberRole` are awaited but their result is not
  checked before the push is sent. A silently refused write would still tell
  the person they are in.
- **Round start / finish** - already correct, checks `.ok` first.
- **Field group save, team draft save, card signing** - already correct.

## Still open from the 22 Aug test pass

- **Pro upgrade does not actually upgrade** (step 83). The screen returns to
  the Pro tab correctly but the tournament stays free. Needs investigation.
- **Post-round awards should be listed as Pro** in the feature list (step 81).
- **Tee It Up shows all players, not just your group** (step 89). Needs a
  closer look - it may be the organizer group picker being mistaken for the
  roster, or a genuine scoping bug.
- **Rounds tab is too busy.** TJ wants more of it behind tabs or folds.
- **Push cannot be received on the computer** (steps 30, 74). Web push needs
  notification permission, which Computer B does not have. The test document
  should stop asking for it - swap the roles or mark those rows N/A.

## Open questions for TJ

- Should teams be locked once the FIRST round starts, or only while a round is
  live? Currently the latter. Locking at first start is simpler to explain and
  harder to get wrong, but it means a late dropout cannot be handled without
  reopening a round.
- Should a round be finishable at all when scores are missing? It now warns and
  names the count, but still allows it. The alternative is refusing outright,
  which risks stranding a group whose last player never enters a card.

## Bundle BA - live trip fixes (Stark-Young Invitational, Dec 11 2026)

Shipped (code only, no SQL):
- [x] Live scores catch up when the phone wakes, refocuses or regains signal, plus a 20s backstop poll while a round is in play; the live connection rebuilds itself after an error (`src/lib/useResync.ts`, `useLiveRound.ts`, `TripStateContext.tsx`).
- [x] Bottom bar no longer strands mid-screen on iOS: centered without a transform, solid background (no blur), own layer, and a settle-scroll after the keyboard closes (`BottomNav.tsx`).
- [x] Score entry says when a match is split across two tee times ("X is in the other group - this match moves once both groups enter a hole") (`HoleByHoleEntry.tsx`).

Found in Round 2 (not code bugs, but worth fixing in product):
- [ ] Round 2 groups were changed mid-day so both best ball matches were split across the two tee times. Each group saw both matches and holes only counted once all 4 had entered. Add a warning in Manage when a tee-time edit splits a match (non-blocking).
- [ ] The 12:00 group only entered holes 1-9; everyone confirmed and the round closed with both matches decided on 9 holes (Stark 2 up x2, 6 pts). Don't let a card be confirmed (or a round auto-close as decided) when a match has unplayed holes - ask the organizer instead.
- [ ] Match allowance was 50% on Round 2 (set at creation). Strokes ARE per match (off the low man of the 4). Make the allowance visible on the match card ("Shiv gets 10 - 50% of the difference").
- [ ] Instant finalize when the last group signs (from Round 1 feedback), "casual round - no team points" on the scoreboard, podium message that names who is still outstanding.

## Bundle BB - quiet pops on individual net + BA catch-up (Dec 12 2026)

Includes everything in BA (deploy BB alone if BA was never deployed).
- [x] Individual net (net_score) scorecard: pops shown as small grey dots, no "1 stroke here" text; explainer renamed "Pops this round" with one line on why they still matter (live board fairness, countback). Match games unchanged (`HoleByHoleEntry.tsx`).
- [x] Sunday net round worth 2 per top-4 place: done in data (rounds.game.placeValue = 2), no code. Trip target corrected to 14.5 (28 points); R3 and R5 points_available set to 8.
- [ ] Post-trip: Manage > Scoring should show and warn when winning_number no longer matches the rounds' totals.
