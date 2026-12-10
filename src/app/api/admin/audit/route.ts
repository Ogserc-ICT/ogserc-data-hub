import { currentUser } from "@/lib/auth";
import { AUDIT_ACTIONS, audit, type AuditAction } from "@/lib/audit";
import { parseAuditFilter, queryAudit } from "@/lib/audit-query";

export const dynamic = "force-dynamic";
const MAX_ROWS = 50000;

/** The audit log as CSV, with the same filters as Admin › Audit log. Administrators only. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (!user.isAdmin) return new Response("Only administrators can export the audit log.", { status: 403 });
  const f = parseAuditFilter(new URL(req.url).searchParams);
  const rows = await queryAudit(f, MAX_ROWS);
  await audit({ action: "download.audit_log", actor: user, licenseeId: null, summary: `Exported ${rows.length} audit log entries`, details: { filter: Object.fromEntries(Object.entries(f).filter(([, v]) => v != null)) } });

  // Quote every field; prefix values that a spreadsheet would run as a formula.
  const q = (v: unknown) => {
    let s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lagos = (d: Date) => new Date(d.getTime() + 3600000).toISOString().replace("T", " ").slice(0, 19);
  const head = ["time (Africa/Lagos)", "time (UTC)", "actor type", "actor", "actor id", "role", "licensee", "action", "action label", "summary", "target type", "target id", "ip", "user agent", "details"];
  const lines = rows.map((r) => [
    lagos(r.at), r.at.toISOString(), r.actorType, r.actorName, r.actorId, r.actorRole, r.licenseeId, r.action,
    AUDIT_ACTIONS[r.action as AuditAction] ?? r.action, r.summary, r.targetType, r.targetId, r.ip, r.userAgent, r.details,
  ].map(q).join(","));
  const stamp = lagos(new Date()).slice(0, 10);
  return new Response("﻿" + [head.map(q).join(","), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="OGSERC-audit-log-${stamp}.csv"`, "Cache-Control": "no-store" },
  });
}
