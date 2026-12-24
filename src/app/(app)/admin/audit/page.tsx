import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { AUDIT_ACTIONS, AUDIT_AREAS, type AuditAction } from "@/lib/audit";
import { parseAuditFilter, queryAudit, type AuditFilter } from "@/lib/audit-query";

const PAGE = 100;

/** Pill colour: refusals and failures in red, removals in grey, everything else neutral blue. */
function tone(action: string) {
  if (/failed|blocked|auth_failed/.test(action)) return "s-queried";
  if (/deleted|cleared|revoked|retired|deactivated|discarded/.test(action)) return "s-flagged";
  if (/accepted|filed|login$/.test(action)) return "s-validated";
  return "s-received";
}

const when = (d: Date) => ({
  date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Lagos" }),
  time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Africa/Lagos" }),
});

const qs = (f: AuditFilter, extra: Record<string, string | number | null> = {}) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v != null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

function targetLink(type: string | null, id: string | null) {
  if (!type || !id) return null;
  if (type === "submission") return <Link href={`/submissions/${id}`}>Open submission</Link>;
  if (type === "referral") return <Link href={`/sbt/referral/${id}`}>Open referral</Link>;
  if (type === "message_thread") return <Link href={`/messages/${id}`}>Open conversation</Link>;
  return null;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = parseAuditFilter(sp);
  const page = Math.max(1, Math.min(10000, Number(sp.page) || 1));
  const [rows, users, lics] = await Promise.all([
    queryAudit(f, PAGE + 1, (page - 1) * PAGE),
    db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).orderBy(asc(schema.users.name)),
    db.select({ id: schema.licensees.id, name: schema.licensees.name, code: schema.licensees.code }).from(schema.licensees).orderBy(asc(schema.licensees.sortOrder)),
  ]);
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);
  const filtered = Object.values(f).some((v) => v != null);
  const licName = (id: string | null) => (id ? lics.find((l) => l.id === id)?.code || id : null);

  return (
    <section className="view">
      <div className="card-head">
        <div>
          <p className="legend"><Link href="/admin">Admin</Link> /</p>
          <h2>Audit log</h2>
          <p className="sub">
            Everything done in the Hub, newest first: sign-ins and failed attempts, account and licensee changes, uploads, filings and reviews,
            settings, report edits, SBT referrals, plan evaluations, API filings and downloads. Entries cannot be edited or deleted from the Hub. Times are Africa/Lagos.
          </p>
        </div>
        <div className="actions">
          <a className="btn" href={`/api/admin/audit${qs(f)}`}>Export CSV</a>
        </div>
      </div>

      <form className="filters" method="get">
        <label className="ctl" htmlFor="a-area">Area
          <select id="a-area" name="area" defaultValue={f.area ?? ""}>
            <option value="">All</option>
            {Object.entries(AUDIT_AREAS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="ctl" htmlFor="a-action">Action
          <select id="a-action" name="action" defaultValue={f.action ?? ""}>
            <option value="">All</option>
            {Object.entries(AUDIT_ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="ctl" htmlFor="a-actor">Person
          <select id="a-actor" name="actor" defaultValue={f.actor ?? ""}>
            <option value="">Anyone</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
        </label>
        <label className="ctl" htmlFor="a-lic">Licensee
          <select id="a-lic" name="licensee" defaultValue={f.licensee ?? ""}>
            <option value="">Any</option>
            {lics.map((l) => <option key={l.id} value={l.id}>{l.code || l.name}</option>)}
          </select>
        </label>
        <label className="ctl" htmlFor="a-from">From <input id="a-from" type="date" name="from" defaultValue={f.from ?? ""} /></label>
        <label className="ctl" htmlFor="a-to">To <input id="a-to" type="date" name="to" defaultValue={f.to ?? ""} /></label>
        <label className="ctl" htmlFor="a-q">Search <input id="a-q" name="q" defaultValue={f.q ?? ""} placeholder="Name, email, IP, ID…" /></label>
        {f.targetType && <input type="hidden" name="targetType" value={f.targetType} />}
        {f.targetId && <input type="hidden" name="targetId" value={f.targetId} />}
        <button type="submit">Apply</button>
        {filtered && <Link href="/admin/audit" className="legend">Clear filters</Link>}
      </form>
      {f.targetId && <p className="notice">Showing the history of {f.targetType} <code>{f.targetId}</code>.</p>}

      <div className="card">
        {shown.length ? (
          <div className="scroll">
            <table className="compact">
              <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
              <tbody>
                {shown.map((r) => {
                  const t = when(r.at);
                  const hasDetails = Object.keys(r.details).length > 0;
                  return (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{t.date}<small style={{ display: "block", color: "var(--muted)" }}>{t.time}</small></td>
                      <td className="lic">
                        {r.actorType === "user" && r.actorId ? <Link href={`/admin/audit${qs({ ...f, actor: r.actorId })}`}>{r.actorName}</Link> : r.actorName}
                        <small>{[r.actorType === "user" ? r.actorRole : r.actorType === "api" ? "API key" : r.actorType === "system" ? "System" : "Not signed in", licName(r.licenseeId), r.ip].filter(Boolean).join(" · ")}</small>
                      </td>
                      <td>
                        <span className={`pill ${tone(r.action)}`}>{AUDIT_ACTIONS[r.action as AuditAction] ?? r.action}</span>
                        <div style={{ marginTop: 4, maxWidth: "60ch" }}>{r.summary}</div>
                        {r.targetType && r.targetId && (
                          <small className="legend" style={{ display: "flex", gap: 10, marginTop: 2 }}>
                            {targetLink(r.targetType, r.targetId)}
                            <Link href={`/admin/audit?targetType=${encodeURIComponent(r.targetType)}&targetId=${encodeURIComponent(r.targetId)}`}>History</Link>
                          </small>
                        )}
                      </td>
                      <td style={{ minWidth: 180 }}>
                        {hasDetails || r.userAgent ? (
                          <details>
                            <summary className="legend" style={{ cursor: "pointer" }}>Show</summary>
                            {hasDetails && <pre className="code" style={{ maxWidth: 520, maxHeight: 320, overflow: "auto", marginTop: 6 }}>{JSON.stringify(r.details, null, 2)}</pre>}
                            {r.userAgent && <small className="legend" style={{ display: "block", marginTop: 4, maxWidth: 520 }}>{r.userAgent}</small>}
                          </details>
                        ) : <span className="legend">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">{filtered ? "No entries match these filters." : "Nothing has been recorded yet."}</div>}
        {(page > 1 || more) && (
          <div className="actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
            {page > 1 ? <Link className="btn" href={`/admin/audit${qs(f, { page: page - 1 })}`}>← Newer</Link> : <span />}
            <span className="legend">Page {page} · entries {(page - 1) * PAGE + 1}–{(page - 1) * PAGE + shown.length}</span>
            {more ? <Link className="btn" href={`/admin/audit${qs(f, { page: page + 1 })}`}>Older →</Link> : <span />}
          </div>
        )}
      </div>
    </section>
  );
}
