import "server-only";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import type { AuditActorType } from "@/db/schema";

/**
 * Every action the audit log records, with the label shown on Admin › Audit log.
 * The part before the dot is the area, used to filter the log.
 */
export const AUDIT_ACTIONS = {
  "auth.login": "Signed in",
  "auth.login_failed": "Sign-in failed",
  "auth.login_blocked": "Sign-in refused",
  "auth.logout": "Signed out",
  "auth.password_changed": "Changed own password",
  "auth.password_change_failed": "Password change failed",

  "user.created": "User created",
  "user.password_reset": "Password reset",
  "user.deactivated": "User deactivated",
  "user.reactivated": "User reactivated",
  "user.deleted": "User deleted",

  "licensee.created": "Licensee added",
  "licensee.updated": "Licensee updated",
  "licensee.retired": "Licensee retired",
  "licensee.restored": "Licensee restored",
  "hub.aliases_updated": "Hub names updated",

  "apikey.created": "API key issued",
  "apikey.revoked": "API key revoked",
  "api.auth_failed": "API call with bad key",

  "submission.uploaded": "Workbook uploaded",
  "submission.filed": "Submission filed",
  "submission.file_failed": "Filing failed",
  "submission.discarded": "Submission discarded",
  "submission.accepted": "Submission accepted",
  "submission.queried": "Submission queried",
  "submission.reset": "Review reset",
  "submission.api_filed": "Filed through API",
  "submission.cleared": "Submissions cleared",

  "settings.updated": "Settings changed",
  "commission.activity_saved": "Commission activity saved",
  "report.note_saved": "Report commentary saved",
  "report.status_changed": "Report status changed",
  "referral.logged": "SBT referral logged",
  "referral.updated": "SBT referral updated",
  "plan.recorded": "Plan recorded",
  "plan.scored": "Plan evaluation saved",

  "message.thread_started": "Conversation started",
  "message.sent": "Message sent",
  "message.thread_closed": "Conversation closed",
  "message.thread_reopened": "Conversation reopened",

  "download.workbook": "Data workbook downloaded",
  "download.submission_file": "Original file downloaded",
  "download.issues": "Issues list downloaded",
  "download.template": "Return template downloaded",
  "download.audit_log": "Audit log exported",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_AREAS: Record<string, string> = {
  auth: "Sign-in and passwords", user: "Users", licensee: "Licensees", hub: "Business hubs", apikey: "API keys", api: "API access",
  submission: "Submissions", settings: "Settings", commission: "Commission activity", report: "Market report",
  referral: "SBT referrals", plan: "Generation plans", message: "Messages", download: "Downloads",
};

/** Who did it. A signed-in user (CurrentUser fits), an API key, someone not signed in, or the system (seed scripts). */
export type AuditActor =
  | { uid: string; name: string; role: string; lic: string | null }
  | { apiKeyId: string; keyLabel: string; licenseeId: string }
  | { anonymous: string }
  | "system";

export type AuditEntry = {
  action: AuditAction;
  actor: AuditActor;
  summary: string;
  target?: { type: string; id: string };
  /** The licensee the action concerns; defaults to the actor's own licensee. */
  licenseeId?: string | null;
  details?: Record<string, unknown>;
};

async function requestContext(): Promise<{ ip: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    return {
      ip: h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || null,
      userAgent: h.get("user-agent")?.slice(0, 300) || null,
    };
  } catch {
    return { ip: null, userAgent: null }; // outside a request, e.g. the seed script
  }
}

function actorFields(a: AuditActor): { actorType: AuditActorType; actorId: string | null; actorName: string; actorRole: string | null; lic: string | null } {
  if (a === "system") return { actorType: "system", actorId: null, actorName: "System", actorRole: null, lic: null };
  if ("anonymous" in a) return { actorType: "anonymous", actorId: null, actorName: a.anonymous.slice(0, 254) || "Unknown", actorRole: null, lic: null };
  if ("apiKeyId" in a) return { actorType: "api", actorId: a.apiKeyId, actorName: `API: ${a.keyLabel}`, actorRole: "api", lic: a.licenseeId };
  return { actorType: "user", actorId: a.uid, actorName: a.name, actorRole: a.role, lic: a.lic };
}

/**
 * Records one entry in the audit log. Call it after the action has succeeded (or, for refusals, after deciding to refuse).
 * A failure to write the log is reported to the server console but never undoes or blocks the action itself.
 */
export async function audit(e: AuditEntry): Promise<void> {
  try {
    const a = actorFields(e.actor);
    const ctx = await requestContext();
    await db.insert(schema.auditLog).values({
      actorType: a.actorType, actorId: a.actorId, actorName: a.actorName, actorRole: a.actorRole,
      licenseeId: e.licenseeId !== undefined ? e.licenseeId : a.lic,
      action: e.action, targetType: e.target?.type ?? null, targetId: e.target?.id ?? null,
      summary: e.summary.slice(0, 1000), details: e.details ?? {}, ip: ctx.ip, userAgent: ctx.userAgent,
    });
  } catch (err) {
    console.error("audit log write failed", e.action, err);
  }
}

/** Keys whose values differ between two objects, with before and after, for "what changed" details. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) out[k] = { from: before[k] ?? null, to: after[k] ?? null };
  return out;
}
