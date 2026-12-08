// Light / dark / match the phone. Remembered on this device only.
// The marketing pages (front page, about, contact, privacy, terms) are
// designed light and always stay light.

export type ThemeChoice = "light" | "dark" | "system";

const KEY = "tb_theme";

export const MARKETING_PATH = /^\/($|about|contact|privacy|terms)(\/|$)/;

export function getTheme(): ThemeChoice {
  if (typeof window === "undefined") return "light";
  try {
    const t = window.localStorage.getItem(KEY);
    return t === "dark" || t === "system" ? t : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(choice: ThemeChoice = getTheme(), path = typeof window !== "undefined" ? window.location.pathname : "/") {
  if (typeof document === "undefined") return;
  const prefersDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const dark = !MARKETING_PATH.test(path) && (choice === "dark" || (choice === "system" && Boolean(prefersDark)));
  document.documentElement.classList.toggle("dark", dark);
}

export function setTheme(choice: ThemeChoice) {
  try {
    window.localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: still applies for this visit */
  }
  applyTheme(choice);
}

/** Runs before the page paints, so a dark page never flashes white first. */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem('${KEY}');var p=location.pathname;var m=/^\\/($|about|contact|privacy|terms)(\\/|$)/.test(p);var d=!m&&(t==='dark'||(t==='system'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches));if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
