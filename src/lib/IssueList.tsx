import type { Issue } from "@/db/schema";
import { issueKind } from "./issues";
import { periodLabel } from "./periods";

const RANK: Record<Issue["level"], number> = { error: 0, warning: 1, info: 2 };
const MAX_CASES = 300;

/**
 * Errors first, then warnings, then notices, grouped by message so long lists stay readable.
 * With mustFix (a licensee's own unfiled return) every flag is shown as one to correct, and each case is listed.
 */
export function IssueList({ issues, limit = 12, mustFix = false }: { issues: Issue[]; limit?: number; mustFix?: boolean }) {
  if (!issues.length) return <ul className="checks"><li className="pass"><span className="mk">✓</span><span>No problems found.</span></li></ul>;
  const groups = new Map<string, { level: Issue["level"]; message: string; explain: boolean; explanation?: string; cases: { ref: string; message: string }[] }>();
  for (const i of issues) {
    const msg = issueKind(i.message);
    const k = `${i.level}|${msg}`;
    const g = groups.get(k) ?? { level: i.level, message: msg, explain: !!i.explain, explanation: i.explanation, cases: [] };
    if (i.ref || i.period) g.cases.push({ ref: [i.ref, i.period ? periodLabel(i.period, "short") : ""].filter(Boolean).join(", "), message: i.message });
    groups.set(k, g);
  }
  const list = [...groups.values()].sort((a, b) => RANK[a.level] - RANK[b.level] || b.cases.length - a.cases.length);
  return (
    <ul className="checks">
      {list.slice(0, limit).map((g) => {
        const fix = g.level === "error" || (mustFix && g.level === "warning");
        const n = `${g.cases.length} case${g.cases.length > 1 ? "s" : ""}`;
        return (
          <li key={g.level + g.message} className={fix ? "err" : g.level === "info" ? "info" : "fail"}>
            <span className="mk">{fix ? "✕" : g.level === "info" ? "i" : "!"}</span>
            <div>
              {g.message}
              {g.cases.length > 0 && (mustFix && fix ? (
                <details className="cases" open={g.cases.length <= 5}>
                  <summary>{n} to correct{g.explain ? " or explain" : ""}</summary>
                  <ul>
                    {g.cases.slice(0, MAX_CASES).map((c, i) => <li key={i}><b>{c.ref}</b>: {c.message}</li>)}
                    {g.cases.length > MAX_CASES && <li>{g.cases.length - MAX_CASES} more. Download the full list.</li>}
                  </ul>
                </details>
              ) : <small className="refs"> {n}: {g.cases.slice(0, 4).map((c) => c.ref).join("; ")}{g.cases.length > 4 ? "; …" : ""}</small>)}
              {g.explanation && <blockquote className="explanation"><b>Licensee&apos;s explanation:</b> {g.explanation}</blockquote>}
            </div>
          </li>
        );
      })}
      {list.length > limit && <li className="legend">{list.length - limit} more kinds of issue. Download the issue list to see them all.</li>}
    </ul>
  );
}
