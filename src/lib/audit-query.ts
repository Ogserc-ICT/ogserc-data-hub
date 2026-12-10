import "server-only";
import { and, desc, eq, gte, ilike, like, lt, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { AUDIT_ACTIONS, AUDIT_AREAS } from "./audit";

export type AuditFilter = {
  area: string | null; action: string | null; actor: string | null; licensee: string | null;
  from: string | null; to: string | null; q: string | null; targetType: string | null; targetId: string | null;
};

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const str = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Reads the filter from query-string parameters, dropping anything malformed. */
export function parseAuditFilter(sp: Record<string, string | string[] | undefined> | URLSearchParams): AuditFilter {
  const get = (k: string) => (sp instanceof URLSearchParams ? sp.get(k) ?? undefined : sp[k]);
  const area = str(get("area")), action = str(get("action"));
  return {
    area: area && area in AUDIT_AREAS ? area : null,
    action: action && action in AUDIT_ACTIONS ? action : null,
    actor: str(get("actor"), 64), licensee: str(get("licensee"), 40),
    from: isDate(get("from")) ? (get("from") as string) : null, to: isDate(get("to")) ? (get("to") as string) : null,
    q: str(get("q")), targetType: str(get("targetType"), 40), targetId: str(get("targetId"), 120),
  };
}

const LAGOS = "+01:00"; // West Africa Time, no daylight saving
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function where(f: AuditFilter): SQL | undefined {
  const t = schema.auditLog;
  const c: SQL[] = [];
  if (f.action) c.push(eq(t.action, f.action));
  else if (f.area) c.push(like(t.action, `${f.area}.%`));
  if (f.actor) c.push(eq(t.actorId, f.actor));
  if (f.licensee) c.push(eq(t.licenseeId, f.licensee));
  if (f.from) c.push(gte(t.at, new Date(`${f.from}T00:00:00${LAGOS}`)));
  if (f.to) c.push(lt(t.at, new Date(`${nextDay(f.to)}T00:00:00${LAGOS}`)));
  if (f.targetType) c.push(eq(t.targetType, f.targetType));
  if (f.targetId) c.push(eq(t.targetId, f.targetId));
  if (f.q) {
    const p = `%${escapeLike(f.q)}%`;
    c.push(or(ilike(t.summary, p), ilike(t.actorName, p), ilike(t.targetId, p), ilike(t.ip, p))!);
  }
  return c.length ? and(...c) : undefined;
}

/** Newest first. Asks for one row more than the page so the caller knows whether there is a next page. */
export function queryAudit(f: AuditFilter, limit: number, offset = 0) {
  return db.select().from(schema.auditLog).where(where(f)).orderBy(desc(schema.auditLog.at), desc(schema.auditLog.id)).limit(limit).offset(offset);
}
