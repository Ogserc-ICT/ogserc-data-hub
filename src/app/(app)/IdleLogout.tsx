"use client";
import { useEffect, useRef, useState } from "react";
import { idleLogout, logout } from "../login/actions";

const WARN_SECONDS = 30;
const PING_EVERY_MS = 30_000;
const LAST_ACTIVE = "ogserc_last_active";
const LAST_PING = "ogserc_last_ping";
const SIGNED_OUT = "ogserc_signed_out";
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"] as const;

const read = (k: string) => Number(localStorage.getItem(k)) || 0;

/**
 * Signs the user out after `minutes` without activity, with a warning WARN_SECONDS before. Activity in any open tab of the Hub
 * counts, so reading in one tab does not sign out another. While the user is active, /api/session is asked at most every
 * PING_EVERY_MS, so the server's own idle limit (a minute longer, in session.ts) never ends a session the browser keeps.
 */
export default function IdleLogout({ minutes }: { minutes: number }) {
  const limit = minutes * 60_000;
  const [left, setLeft] = useState<number | null>(null); // seconds until sign-out, while the warning shows
  const warning = useRef(false);
  const leaving = useRef(false);

  useEffect(() => {
    const leave = (idle: boolean) => {
      if (leaving.current) return;
      leaving.current = true;
      localStorage.setItem(SIGNED_OUT, String(Date.now()));
      if (idle) idleLogout().catch(() => location.assign("/login?idle=1"));
      else location.assign("/login?expired=1");
    };
    const ping = async () => {
      localStorage.setItem(LAST_PING, String(Date.now()));
      try {
        const r = await fetch("/api/session", { cache: "no-store" });
        if (r.status === 401) leave(false);
      } catch { /* offline: the next activity tries again */ }
    };
    const active = () => {
      // Once the warning shows, only "Stay signed in" keeps the session, so a nudged mouse does not hide it unread.
      if (warning.current || leaving.current) return;
      const now = Date.now();
      if (now - read(LAST_ACTIVE) > 1000) localStorage.setItem(LAST_ACTIVE, String(now));
      if (now - read(LAST_PING) > PING_EVERY_MS) void ping();
    };
    const tick = () => {
      const idleMs = Date.now() - read(LAST_ACTIVE);
      if (idleMs >= limit) return leave(true);
      const remaining = Math.ceil((limit - idleMs) / 1000);
      warning.current = remaining <= WARN_SECONDS;
      setLeft(warning.current ? remaining : null);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === SIGNED_OUT && !leaving.current) { leaving.current = true; location.assign("/login?idle=1"); }
      if (e.key === LAST_ACTIVE) tick();
    };

    localStorage.setItem(LAST_ACTIVE, String(Date.now()));
    EVENTS.forEach((ev) => window.addEventListener(ev, active, { passive: true }));
    window.addEventListener("storage", onStorage);
    // Timers are slowed in background tabs, so check again as soon as the tab is seen.
    document.addEventListener("visibilitychange", tick);
    const id = window.setInterval(tick, 1000);
    return () => {
      EVENTS.forEach((ev) => window.removeEventListener(ev, active));
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", tick);
      window.clearInterval(id);
    };
  }, [limit]);

  const stay = () => {
    warning.current = false;
    setLeft(null);
    localStorage.setItem(LAST_ACTIVE, String(Date.now()));
    localStorage.setItem(LAST_PING, "0");
    void fetch("/api/session", { cache: "no-store" });
  };

  if (left == null) return null;
  return (
    <div className="idle-scrim">
      <div className="card idle-box" role="alertdialog" aria-modal="true" aria-labelledby="idle-h" aria-describedby="idle-p">
        <h3 id="idle-h">Are you still there?</h3>
        <p id="idle-p" className="sub">There has been no activity for a while. For security, you will be signed out in <b>{left} second{left === 1 ? "" : "s"}</b>, and anything not yet saved or submitted will be lost.</p>
        <div className="row-end">
          <button type="button" onClick={signOut}>Sign out</button>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
          <button type="button" className="primary" onClick={stay} autoFocus>Stay signed in</button>
        </div>
      </div>
    </div>
  );

  function signOut() {
    leaving.current = true;
    localStorage.setItem(SIGNED_OUT, String(Date.now()));
    void logout();
  }
}
