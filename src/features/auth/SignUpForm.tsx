"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import {
  StateSelect,
  useUsernameCheck,
  UsernameHint,
} from "@/features/account/identity";

export function SignUpForm() {
  // The tournament an invite link pointed at. Carried through sign-up and the
  // email confirmation so a new player lands IN the tournament, not on an
  // empty dashboard wondering where it went.
  const [next, setNext] = useState("");
  useEffect(() => {
    try {
      const p = new URLSearchParams(window.location.search).get("next");
      if (p && p.startsWith("/")) setNext(p);
    } catch {
      /* ignore */
    }
  }, []);
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [city, setCity] = useState("");
  const [stateAbbr, setStateAbbr] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const usernameStatus = useUsernameCheck(username);

  const phoneValid = /^\d{3}-\d{3}-\d{4}$/.test(phone);

  // What's still missing, by field. Shown once they try to create the account,
  // so nobody is left staring at a grey button wondering why it won't work.
  const [tried, setTried] = useState(false);
  const problems: Partial<Record<"first" | "last" | "username" | "city" | "state" | "email" | "phone" | "password", string>> = {};
  if (!firstName.trim()) problems.first = "Add your first name";
  if (!lastName.trim()) problems.last = "Add your last name";
  if (!username.trim()) problems.username = "Pick a username";
  else if (usernameStatus !== "available") problems.username = "Pick a username that's available";
  if (!city.trim()) problems.city = "Add your city";
  if (!stateAbbr.trim()) problems.state = "Pick your state";
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) problems.email = email.trim() ? "Check your email address" : "Add your email";
  if (!phoneValid) problems.phone = phone ? "Enter a 10-digit phone number" : "Add your phone number";
  if (password.length < 8) problems.password = "Use at least 8 characters";
  const missing = Object.keys(problems).length;
  const canSubmit = missing === 0 && !busy;
  const err = (k: keyof typeof problems) => (tried ? problems[k] : undefined);

  async function submit() {
    if (busy) return;
    if (missing > 0) {
      setTried(true);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signUp({
      firstName,
      lastName,
      username,
      city,
      state: stateAbbr,
      email,
      phone,
      password,
      marketingOptIn,
      smsOptIn,
      next: next || undefined,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Something went wrong. Please try again.");
      return;
    }
    if (result.needsConfirmation) {
      setSentTo(email.trim());
    } else {
      window.location.href = next || "/home";
    }
  }

  if (sentTo) {
    return (
      <div className="text-center">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/20 text-2xl">
          📧
        </span>
        <h1 className="font-anton text-3xl tracking-tight text-fairway-900">Check Your Email</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          We sent a confirmation link to <b>{sentTo}</b>. Click it to verify your
          account, then come back and sign in.
        </p>
        <a
          href={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}
          className="mt-6 inline-block w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white"
        >
          Go to sign in
        </a>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-anton text-3xl tracking-tight text-fairway-900">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500">
        Join TourneyBirdie to run and play in tournaments. Fields marked{" "}
        <span className="font-black text-red-600">*</span> are required.
      </p>

      <div className="mt-6 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" required error={err("first")}>
            <input
              className={inputClass}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Alex"
              autoComplete="given-name"
            />
          </Field>
          <Field label="Last name" required error={err("last")}>
            <input
              className={inputClass}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Carter"
              autoComplete="family-name"
            />
          </Field>
        </div>
        <Field label="Username" hint="how friends find you" required error={err("username")}>
          <input
            className={inputClass}
            value={username}
            onChange={(e) =>
              setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase())
            }
            placeholder="tjstark2"
            autoCapitalize="none"
            autoComplete="off"
          />
          <UsernameHint status={usernameStatus} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City" required error={err("city")}>
            <input
              className={inputClass}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="San Diego"
            />
          </Field>
          <Field label="State" required error={err("state")}>
            <StateSelect value={stateAbbr} onChange={setStateAbbr} />
          </Field>
        </div>
        <Field label="Email" required error={err("email")}>
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </Field>
        <Field label="Phone" required error={err("phone")}>
          <input
            className={inputClass}
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(formatPhone(e.target.value))}
            placeholder="123-456-7890"
            autoComplete="tel"
          />
        </Field>
        <Field label="Password" hint="At least 8 characters" required error={err("password")}>
          <input
            className={inputClass}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
          />
        </Field>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-sand-50 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-fairway-900"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
          />
          <span className="text-sm text-slate-600">
            Email me product updates and tournament news.
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-sand-50 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-fairway-900"
            checked={smsOptIn}
            onChange={(e) => setSmsOptIn(e.target.checked)}
          />
          <span className="text-sm text-slate-600">
            Text me tournament alerts (tee times, results). Message &amp; data
            rates may apply.
          </span>
        </label>

        {tried && missing > 0 ? (
          <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-bold text-red-700">
            {missing === 1 ? "1 thing is missing" : `${missing} things are missing`} - marked in red above.
          </p>
        ) : null}

        {error ? (
          <p className="text-sm font-bold text-red-600">{error}</p>
        ) : null}

        <button
          onClick={submit}
          disabled={busy}
          className="w-full rounded-2xl bg-fairway-900 px-4 py-4 font-black text-white disabled:opacity-50"
        >
          {busy ? "Creating account…" : "Create account"}
        </button>

        <p className="text-center text-xs leading-5 text-slate-400">
          By creating an account you agree to our Terms of Service and Privacy
          Policy.
        </p>
        <p className="text-center text-sm text-slate-500">
          Already have an account?{" "}
          <a
            href={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}
            className="font-black text-fairway-900"
          >
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-2xl border-[1.5px] border-sand-200 bg-white px-4 py-3.5 text-base outline-none focus:border-fairway-900";

// Digits only, auto-inserting dashes as the user types: ###-###-####
function formatPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

function Field({
  label,
  hint,
  required,
  error,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={error ? "[&_input]:border-red-400 [&_input]:bg-red-50/40 [&_select]:border-red-400" : undefined}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
          {label}
          {required ? <span className="ml-0.5 text-red-600" aria-hidden="true">*</span> : null}
        </label>
        {hint ? <span className="text-right text-xs text-slate-400">{hint}</span> : null}
      </div>
      {children}
      {error ? <p className="mt-1 text-xs font-bold text-red-600">{error}</p> : null}
    </div>
  );
}
