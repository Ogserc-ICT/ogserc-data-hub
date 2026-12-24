// Edge-safe session helpers (used by middleware and server code).
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@/db/schema";

export const SESSION_COOKIE = "ogserc_session";
export const SESSION_HOURS = 12;
/** A session with no activity for this long is signed out by the browser (IdleLogout.tsx), after a 30-second warning. */
export const IDLE_MINUTES = 4;
/**
 * The server's own limit is a minute longer, so the browser always signs out first (and the sign-out is logged), while a
 * session left in a closed tab still ends. Page requests push the server deadline back at most once a minute; the browser's
 * activity check (/api/session, at most every 30 seconds) always does, so the server deadline stays ahead of the browser's.
 */
const SERVER_IDLE_SECONDS = (IDLE_MINUTES + 1) * 60;
const IDLE_REFRESH_SECONDS = 60;
export { NO_ACTIVITY_HEADER } from "./activity";

/** sv: the user's session version when signed in. mcp: must change password before using the Hub. */
export type SessionPayload = { uid: string; role: Role; lic: string | null; name: string; sv: number; mcp: boolean };
/** idle: when the session ends unless the user is active again (Unix seconds). exp: the absolute end, SESSION_HOURS after sign-in. */
export type Session = SessionPayload & { idle: number; exp: number };

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters.");
  return new TextEncoder().encode(s);
}

const now = () => Math.floor(Date.now() / 1000);

/** A new session, or (with exp) the same session with its idle deadline pushed back; the absolute end never moves. */
export async function signSession(p: SessionPayload, exp?: number): Promise<string> {
  return new SignJWT({ ...p, idle: now() + SERVER_IDLE_SECONDS })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp ?? `${SESSION_HOURS}h`)
    .sign(key());
}

/** The session, or null if there is none, it is forged, it has expired, or it has been idle past the server's limit. */
export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const idle = Number(payload.idle);
    // Tokens issued before the idle limit existed carry no deadline: treat them as idle, so everyone signs in again once.
    if (!Number.isFinite(idle) || idle <= now()) return null;
    return { uid: String(payload.uid), role: payload.role as Role, lic: (payload.lic as string | null) ?? null, name: String(payload.name ?? ""), sv: Number(payload.sv ?? 0), mcp: payload.mcp === true, idle, exp: Number(payload.exp) };
  } catch {
    return null;
  }
}

/** A re-signed token with a fresh idle deadline, or null if the current one is recent enough to keep (unless forced). */
export async function refreshSession(s: Session, force = false): Promise<string | null> {
  if (!force && s.idle - now() > SERVER_IDLE_SECONDS - IDLE_REFRESH_SECONDS) return null;
  const { idle: _i, exp, ...p } = s;
  return signSession(p, exp);
}
