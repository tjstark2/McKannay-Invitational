"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { ProfileResponse } from "@/lib/server/profile";

export type ProfileState = { loading: boolean; data: Extract<ProfileResponse, { ok: true }> | null; error: string | null; reload: () => void };

/** A golfer's profile from the server (stats only where the viewer is allowed). */
export function useProfile(accountId: string | null): ProfileState {
  const [state, setState] = useState<Omit<ProfileState, "reload">>({ loading: true, data: null, error: null });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!accountId) return;
    let off = false;
    void (async () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      const sb = getSupabaseClient();
      const { data: sess } = sb ? await sb.auth.getSession() : { data: { session: null } };
      const token = sess.session?.access_token;
      if (!token) {
        if (!off) setState({ loading: false, data: null, error: "Sign in to see profiles." });
        return;
      }
      const res = await fetch(`/api/profile/${accountId}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      const body = (res ? await res.json().catch(() => null) : null) as ProfileResponse | null;
      if (off) return;
      if (!res || !body) setState({ loading: false, data: null, error: "No connection - try again." });
      else if (!body.ok) setState({ loading: false, data: null, error: body.error });
      else setState({ loading: false, data: body, error: null });
    })();
    return () => {
      off = true;
    };
  }, [accountId, tick]);

  return { ...state, reload };
}
