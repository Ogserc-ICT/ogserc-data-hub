import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { DATASETS } from "@/lib/datasets";
import { periodLabel } from "@/lib/periods";
import { IssueList } from "@/lib/IssueList";
import { blockingIssues, explained, flags, heldBack } from "@/lib/issues";
import { fmt } from "@/lib/ui";
import ReviewControls from "../ReviewControls";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/audit";

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await db.query.submissions.findFirst({ where: eq(schema.submissions.id, id) });
  if (!s || (!user.isCommission && s.licenseeId !== user.lic)) notFound();
  const lic = s.licenseeId ? await db.query.licensees.findFirst({ where: eq(schema.licensees.id, s.licenseeId) }) : null;
  const def = DATASETS[s.dataset];
  const rows = s.rows as Record<string, unknown>[];
  const cols = def.columns;
  const blocked = s.status === "staged" ? blockingIssues(s.issues, !user.isCommission).length : 0;
  const history = user.isCommission
    ? await db.select().from(schema.auditLog).where(and(eq(schema.auditLog.targetType, "submission"), eq(schema.auditLog.targetId, s.id))).orderBy(desc(schema.auditLog.at)).limit(50)
    : [];
  return (
    <section className="view">
      <div className="card-head">
        <div>
          <p className="legend"><Link href="/submissions">Submissions</Link> /</p>
          <h2>{def.label} · {lic?.name ?? "OGSERC"}</h2>
          <p className="sub">
            {s.periods[0] === "register" ? "Register" : s.periods.map((p) => periodLabel(p, "short")).join(", ")} · {fmt(s.rowCount)} rows · {s.channel === "api" ? "API" : s.format}
            {s.fileName ? ` · ${s.fileName}` : ""} · filed by {s.submittedByName} on {s.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        <div className="actions">
          {s.file && <a className="btn" href={`/api/submissions/${s.id}/file`}>Original file</a>}
          {s.issues.length > 0 && <a className="btn" href={`/api/submissions/${s.id}/issues`}>Issues (CSV)</a>}
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Status: {s.status === "accepted" ? "Accepted" : s.status === "queried" ? "Queried" : s.status === "staged" ? (blocked ? "Not filed" : "Awaiting confirmation") : s.status[0].toUpperCase() + s.status.slice(1)}</h3>
          {user.isCommission && ["received", "accepted", "queried"].includes(s.status) && <ReviewControls id={s.id} reviewed={s.status !== "received"} ownSubmission={s.submittedById === user.uid} />}
        </div>
        {s.reviewNote && <p className="notice err">Commission query: {s.reviewNote}</p>}
        {blocked > 0 && <p className="notice err" role="alert">Not filed: {user.isCommission ? `${flags(blocked)} to correct` : heldBack(s.issues)}. <Link href={`/submit/review?ids=${s.id}`}>See the flags</Link>, or <Link href="/submit">upload a corrected workbook</Link>.</p>}
        {user.isCommission && s.status === "received" && explained(s.issues).length > 0 && <p className="notice">The licensee explained {flags(explained(s.issues).length)} instead of correcting the figures. Read the explanations below, then accept the return or query it.</p>}
        {s.status === "staged" && !blocked && <p className="notice">Not filed yet. <Link href={`/submit/review?ids=${s.id}`}>Review and confirm</Link></p>}
        <h3>Checks</h3>
        <IssueList issues={s.issues} limit={20} mustFix={!user.isCommission && s.status === "staged"} />
      </div>
      {user.isCommission && (
        <div className="card">
          <div className="card-head">
            <h3>History</h3>
            {user.isAdmin && <Link className="legend" href={`/admin/audit?targetType=submission&targetId=${s.id}`}>Full audit log</Link>}
          </div>
          {history.length ? (
            <table className="compact">
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td style={{ whiteSpace: "nowrap", width: 1 }}>{h.at.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</td>
                    <td style={{ whiteSpace: "nowrap", width: 1 }}><b>{AUDIT_ACTIONS[h.action as AuditAction] ?? h.action}</b></td>
                    <td>{h.actorName}<small style={{ display: "block", color: "var(--muted)" }}>{h.summary}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="sub small">No recorded activity. Submissions made before the audit log was introduced have no history here.</p>}
        </div>
      )}
      <div className="card">
        <h3>Rows filed</h3>
        <div className="scroll" style={{ maxHeight: "60vh", overflow: "auto" }}>
          <table className="nowrap compact">
            <thead><tr>{cols.map((c) => <th key={c.key}>{c.header}{c.unit ? ` (${c.unit})` : ""}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 500).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} className={typeof r[c.key] === "number" ? "num" : undefined}>{typeof r[c.key] === "number" ? fmt(r[c.key] as number, Number.isInteger(r[c.key]) ? 0 : 2) : String(r[c.key] ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {rows.length > 500 && <span className="legend">Showing 500 of {fmt(rows.length)} rows. The full set is in the Data tab and the workbook download.</span>}
      </div>
    </section>
  );
}
