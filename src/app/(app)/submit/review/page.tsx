import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Issue } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { DATASETS } from "@/lib/datasets";
import { periodLabel } from "@/lib/periods";
import { MAX_EXPLANATION, MIN_EXPLANATION, blockingIssues, countIssues, flags, heldBack, issueKind, mustCorrect, toExplain } from "@/lib/issues";
import { IssueList } from "@/lib/IssueList";
import { fmt } from "@/lib/ui";
import ConfirmButtons, { type ToExplain } from "./ConfirmButtons";

/** One explanation per kind of flag, however many rows it affects. */
function explainKinds(issues: Issue[]): ToExplain[] {
  const m = new Map<string, ToExplain>();
  for (const i of toExplain(issues)) {
    const x = m.get(i.explain!) ?? { code: i.explain!, message: issueKind(i.message), cases: 0 };
    x.cases++;
    m.set(x.code, x);
  }
  return [...m.values()];
}

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const ids = String((await searchParams).ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const subs = ids.length ? await db.select().from(schema.submissions).where(inArray(schema.submissions.id, ids)) : [];
  const visible = subs.filter((s) => user.isCommission || s.licenseeId === user.lic);
  const lics = await db.select().from(schema.licensees);
  const byLicensee = !user.isCommission;
  const blockedOf = (s: (typeof visible)[number]) => (s.status === "staged" ? blockingIssues(s.issues, byLicensee).length : 0);
  const blockedReturns = visible.filter((s) => blockedOf(s));
  const allFlags = blockedReturns.flatMap((s) => s.issues);
  const anyExplain = toExplain(allFlags).length > 0;
  /** Flags on the Feeder List of the same workbook also hold back its feeder return. */
  const registerFlags = (s: (typeof visible)[number]) => (byLicensee && s.dataset === "FEEDER" && s.uploadId
    ? visible.filter((x) => x.dataset === "REGISTER" && x.uploadId === s.uploadId && x.licenseeId === s.licenseeId).reduce((a, x) => a + blockedOf(x), 0) : 0);
  return (
    <section className="view">
      <div>
        <h2>Check the upload</h2>
        <p className="sub">Nothing is filed until you confirm. {byLicensee ? "Every flag must be corrected, or explained where that is allowed, before a return can be submitted." : "Errors must be corrected in the workbook. Commission staff can file a return with warnings after reviewing them; licensees cannot."}</p>
      </div>
      {byLicensee && blockedReturns.length > 0 && (
        <div className="notice err" role="alert">
          <b>Not submitted: {heldBack(allFlags)} in {blockedReturns.map((s) => DATASETS[s.dataset].label).filter((x, i, a) => a.indexOf(x) === i).join(", ")}.</b>
          <ol style={{ margin: "6px 0", paddingLeft: 20 }}>
            <li>Open each item marked ✕ below to see the rows affected, or download the full list.</li>
            <li>Correct those figures in your workbook and save it.</li>
            <li><Link href="/submit">Upload the corrected workbook</Link>. The Hub checks it again.</li>
          </ol>
          {anyExplain && <>If a figure marked “to correct or explain” is right, explain it in the box under that return and submit it. A return that also has flags to correct must be corrected and uploaded first.</>}
        </div>
      )}
      {!visible.length && <div className="empty">There is nothing to review. <Link href="/submit">Upload a workbook</Link></div>}
      {visible.map((s) => {
        const def = DATASETS[s.dataset];
        const { errors, warnings } = countIssues(s.issues);
        const blocked = blockedOf(s), regFlags = registerFlags(s);
        const preview = (s.rows as Record<string, unknown>[]).slice(0, 8);
        const cols = def.columns.filter((c) => preview.some((r) => r[c.key] != null)).slice(0, 9);
        return (
          <div className="card" key={s.id}>
            <div className="card-head">
              <div>
                <h3>{def.label}</h3>
                <p className="sub small">
                  {s.licenseeId ? lics.find((l) => l.id === s.licenseeId)?.name : "OGSERC reference data"} · {s.format} · {fmt(s.rowCount)} rows ·{" "}
                  {s.periods[0] === "register" ? "register" : s.periods.length > 1 ? `${periodLabel(s.periods[0], "short")} to ${periodLabel(s.periods.at(-1)!, "short")}` : periodLabel(s.periods[0])}
                </p>
              </div>
              {byLicensee && blocked ? <span className={`pill ${mustCorrect(s.issues).length ? "s-queried" : "s-flagged"}`}>{flags(blocked)} to {mustCorrect(s.issues).length ? "correct" : "correct or explain"}</span> : <span className={`pill ${errors ? "s-queried" : warnings ? "s-flagged" : "s-validated"}`}>{errors ? `${errors} error${errors > 1 ? "s" : ""}` : warnings ? `${warnings} warning${warnings > 1 ? "s" : ""}` : "Ready"}</span>}
            </div>
            <IssueList issues={s.issues} mustFix={byLicensee && s.status === "staged"} limit={byLicensee ? 100 : 12} />
            {blocked > 0 && <div><a className="btn" href={`/api/submissions/${s.id}/issues`}>Download the list of flags (CSV)</a></div>}
            <div className="scroll">
              <table className="nowrap compact">
                <thead><tr>{cols.map((c) => <th key={c.key}>{c.header}</th>)}</tr></thead>
                <tbody>{preview.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} className={typeof r[c.key] === "number" ? "num" : undefined}>{typeof r[c.key] === "number" ? fmt(r[c.key] as number, Number.isInteger(r[c.key]) ? 0 : 2) : String(r[c.key] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
            <span className="legend">First {preview.length} of {fmt(s.rowCount)} rows.</span>
            {s.status === "staged" ? <ConfirmButtons id={s.id} min={MIN_EXPLANATION} max={MAX_EXPLANATION} explain={byLicensee ? explainKinds(s.issues) : []} blocked={blocked && !byLicensee ? "Correct the errors in the workbook and upload it again." : byLicensee && mustCorrect(s.issues).length ? `Cannot be submitted: ${heldBack(s.issues)}.` : regFlags ? `Cannot be submitted until the Feeder List in the same workbook is corrected (${flags(regFlags)}).` : null} /> : <p className="notice" role="status">{s.status === "discarded" ? "Discarded." : `Filed: ${fmt(s.rowCount)} rows for ${s.periods.length} month${s.periods.length > 1 ? "s" : ""}.`} <Link href={`/submissions/${s.id}`}>View the submission</Link></p>}
          </div>
        );
      })}
    </section>
  );
}
