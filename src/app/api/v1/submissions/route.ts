import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiAuth } from "@/lib/apikey";
import { DATASETS, isDataset } from "@/lib/datasets";
import { FilingRefused, commit, filingErrorMessage, stage } from "@/lib/ingest/commit";
import { applyExplanations, blockingIssues, countIssues, explained, heldBack } from "@/lib/issues";
import { recentPeriods } from "@/lib/periods";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
const MAX_ROWS = 20000;

/**
 * File a return from a licensee system.
 * POST /api/v1/submissions   Authorization: Bearer ogs_…
 * { "dataset": "FEEDER", "rows": [ { "period": "2026-07", "feeder": "…", … } ], "confirm": true }
 * With confirm (the default) a return without flags is filed at once; with confirm false it waits in the Hub for a person to confirm.
 * A return with errors or warnings is not filed (422): correct every flag and send it again. A warning with an explain code
 * may be explained instead: "explanations": { "SUPPLY_ABOVE_NOMINATION": "why the figures are correct" }.
 */
export async function POST(req: Request) {
  const auth = await apiAuth(req);
  if (auth instanceof Response) return auth;
  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: "Body must be JSON." }, { status: 400 }); }
  const b = body as { dataset?: unknown; rows?: unknown; confirm?: unknown; explanations?: unknown };
  if (!isDataset(b.dataset) || DATASETS[b.dataset].filer !== "licensee") return Response.json({ error: "dataset must be one of REGISTER, FEEDER, COMMERCIAL, METERING, COMPLAINTS, GENUNIT, GENPLANT." }, { status: 400 });
  if (!Array.isArray(b.rows) || !b.rows.length) return Response.json({ error: "rows must be a non-empty array." }, { status: 400 });
  if (b.rows.length > MAX_ROWS) return Response.json({ error: `At most ${MAX_ROWS} rows per request.` }, { status: 413 });
  const lic = await db.query.licensees.findFirst({ where: eq(schema.licensees.id, auth.licenseeId) });
  if (!lic?.active) return Response.json({ error: "Licensee is not active." }, { status: 403 });

  const keys = new Set(DATASETS[b.dataset].columns.map((c) => c.key));
  const rows = (b.rows as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => keys.has(k))));
  const id = await stage({ dataset: b.dataset, licenseeId: lic.id, format: "API", channel: "api", rows, parseIssues: [], userId: null, userName: `API: ${auth.keyLabel}`, periodsAllowed: recentPeriods(new Date(), 36) });
  const s = (await db.query.submissions.findFirst({ where: eq(schema.submissions.id, id) }))!;
  let status = s.status as string;
  let superseded: string[] = [];
  const explanations = b.explanations && typeof b.explanations === "object" ? (b.explanations as Record<string, unknown>) : {};
  const issues = applyExplanations(s.issues, explanations);
  // Keep the explanations with the staged return, so a person confirming it later in the Hub sees them.
  if (explained(issues).length) await db.update(schema.submissions).set({ issues }).where(eq(schema.submissions.id, id));
  const blocking = blockingIssues(issues, true).length;
  let failed: { message: string; refused: boolean; error: string } | null = null;
  if (b.confirm !== false && !blocking) {
    try { superseded = (await commit(id, { byLicensee: true, explanations })).superseded; status = "received"; }
    catch (e) {
      failed = { message: filingErrorMessage(e), refused: e instanceof FilingRefused, error: e instanceof Error ? e.message : String(e) };
      if (!failed.refused) console.error(`API filing of submission ${id} failed`, e);
    }
  }
  const { errors, warnings } = countIssues(s.issues);
  await audit({
    action: "submission.api_filed", actor: { apiKeyId: auth.keyId, keyLabel: auth.keyLabel, licenseeId: lic.id }, target: { type: "submission", id },
    summary: `${status === "received" ? "Filed" : "Staged"} ${b.dataset} for ${s.periods.join(", ")} through the API, ${s.rowCount} rows${blocking ? `, ${heldBack(issues)}` : ""}${failed ? `; filing failed: ${failed.message}` : ""}`,
    details: { dataset: b.dataset, rows: s.rowCount, status, errors, warnings, superseded, ...(failed ? { failed: failed.error } : {}), ...(explained(issues).length ? { explanations: Object.fromEntries(explained(issues).map((i) => [i.explain, i.explanation])) } : {}) },
  });
  const level = (l: string) => issues.filter((i) => i.level === l);
  // Refused on purpose: the filer can act on it (422). Anything else is the Hub's fault (500), and the return stays staged.
  if (failed) return Response.json({ id, status, message: failed.message, periods: s.periods, rows: s.rowCount, errors: level("error"), warnings: level("warning"), notices: level("info") }, { status: failed.refused ? 422 : 500 });
  return Response.json({
    id, status, ...(blocking ? { message: `Not filed: ${heldBack(issues)}. Correct every error and warning listed and send the return again. A warning with an \"explain\" code may be explained instead, under \"explanations\".` } : {}),
    periods: s.periods, rows: s.rowCount, errors: level("error"), warnings: level("warning"), notices: level("info"),
  }, { status: blocking ? 422 : 201 });
}
