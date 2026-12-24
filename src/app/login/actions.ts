"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { IDLE_MINUTES, SESSION_COOKIE } from "@/lib/session";
import { accessBlock, currentUser, startSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { clearEmail, lockedFor, recordFailure } from "@/lib/throttle";

export type LoginState = { error?: string };

// A real bcrypt hash of a random string, compared when the email is unknown so response time doesn't reveal which emails exist.
const DUMMY_HASH = "$2a$12$5mLY2v3LliITjG5dav5P2OGaODCWq7ktvUYPrRg3RZXBGfQ1cRWsG";

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const ip = await clientIp();

  const wait = await lockedFor(email, ip);
  // Attempts during a lockout are not logged (the failures that caused it are), so hammering the form cannot fill the audit log.
  if (wait) return { error: `Too many failed sign-in attempts. Try again in ${wait} minute${wait > 1 ? "s" : ""}.` };

  const u = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  const ok = await bcrypt.compare(password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok) {
    await recordFailure(email, ip);
    await audit({
      action: "auth.login_failed", actor: u ? { uid: u.id, name: u.name, role: u.role, lic: u.licenseeId } : { anonymous: email },
      summary: u ? `Wrong password for ${u.email}` : `Sign-in attempt for unknown email ${email}`, details: { email, reason: u ? "wrong password" : "unknown email" },
    });
    return { error: "That email and password do not match an active account." };
  }
  const blocked = await accessBlock(u);
  if (blocked) {
    await audit({ action: "auth.login_blocked", actor: { uid: u.id, name: u.name, role: u.role, lic: u.licenseeId }, summary: `Sign-in refused for ${u.email}: ${u.active ? "licensee suspended or not linked" : "account deactivated"}`, details: { email, reason: blocked } });
    return { error: blocked };
  }

  await clearEmail(email);
  await startSession(u);
  await audit({ action: "auth.login", actor: { uid: u.id, name: u.name, role: u.role, lic: u.licenseeId }, summary: `${u.name} signed in`, details: { email } });
  redirect(u.mustChangePassword ? "/account" : "/");
}

export async function logout() {
  const me = await currentUser();
  if (me) await audit({ action: "auth.logout", actor: me, summary: `${me.name} signed out` });
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/** Called by the browser's idle timer (IdleLogout.tsx) after IDLE_MINUTES without activity. */
export async function idleLogout() {
  const me = await currentUser();
  if (me) await audit({ action: "auth.logout", actor: me, summary: `${me.name} was signed out after ${IDLE_MINUTES} minutes without activity`, details: { reason: "idle" } });
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login?idle=1");
}
