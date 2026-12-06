import Link from "next/link";

export const metadata = { title: "Page not found - TourneyBirdie" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f6f5f0] px-6 text-center">
      <img src="/brand/no-tournaments.png" alt="" aria-hidden="true" className="h-36 w-auto" />
      <h1 className="mt-4 font-anton text-3xl tracking-tight text-ink">Lost ball</h1>
      <p className="mt-2 max-w-xs text-[15px] font-semibold text-slate-600">
        That page isn&apos;t here. Check the link, or head back to your tournaments.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Link
          href="/home"
          className="rounded-2xl bg-fairway-900 px-6 py-3 text-[15px] font-black text-white"
        >
          My tournaments
        </Link>
        <Link href="/" className="rounded-2xl border border-line bg-white px-6 py-3 text-[15px] font-black text-ink">
          TourneyBirdie home
        </Link>
      </div>
    </main>
  );
}
