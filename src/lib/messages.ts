import "server-only";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { MessageSide, MessageThread } from "@/db/schema";
import type { CurrentUser } from "./auth";

export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;

export const sideOf = (u: CurrentUser): MessageSide => (u.isCommission ? "commission" : "licensee");
const otherSide = (u: CurrentUser): MessageSide => (u.isCommission ? "licensee" : "commission");

/** Commission users see every thread; a licensee's users see only their own licensee's. */
function visible(u: CurrentUser): SQL | undefined {
  return u.isCommission ? undefined : eq(schema.messageThreads.licenseeId, u.lic ?? "");
}

/**
 * A thread is unread for a user when its latest message came from the other side and arrived after they last opened it.
 * Replies by colleagues on the same side do not count: the conversation is between the Commission and the licensee.
 */
const unreadExpr = (u: CurrentUser) => sql<boolean>`(${schema.messageThreads.lastMessageBy} = ${otherSide(u)} and ${schema.messageThreads.lastMessageAt} > coalesce(${schema.messageReads.readAt}, 'epoch'::timestamptz))`;
const readJoin = (u: CurrentUser) => and(eq(schema.messageReads.threadId, schema.messageThreads.id), eq(schema.messageReads.userId, u.uid));

export type ThreadRow = MessageThread & { licenseeName: string; unread: boolean; messageCount: number };

export async function listThreads(u: CurrentUser, f: { licenseeId?: string; status?: "open" | "closed" } = {}): Promise<ThreadRow[]> {
  const where = and(
    visible(u),
    u.isCommission && f.licenseeId ? eq(schema.messageThreads.licenseeId, f.licenseeId) : undefined,
    f.status ? eq(schema.messageThreads.status, f.status) : undefined,
  );
  const rows = await db
    .select({
      t: schema.messageThreads,
      licenseeName: schema.licensees.name,
      unread: unreadExpr(u),
      messageCount: sql<number>`(select count(*)::int from ${schema.messages} m where m.thread_id = ${schema.messageThreads.id})`,
    })
    .from(schema.messageThreads)
    .innerJoin(schema.licensees, eq(schema.licensees.id, schema.messageThreads.licenseeId))
    .leftJoin(schema.messageReads, readJoin(u))
    .where(where)
    .orderBy(desc(schema.messageThreads.lastMessageAt))
    .limit(500);
  return rows.map((r) => ({ ...r.t, licenseeName: r.licenseeName, unread: r.unread, messageCount: r.messageCount }));
}

/** How many threads have a message the user has not read, and when the newest visible message arrived (to spot new ones). */
export async function unreadSummary(u: CurrentUser): Promise<{ unread: number; latest: string | null }> {
  const [r] = await db
    .select({
      unread: sql<number>`count(*) filter (where ${unreadExpr(u)})::int`,
      latest: sql<string | null>`max(${schema.messageThreads.lastMessageAt})`,
    })
    .from(schema.messageThreads)
    .leftJoin(schema.messageReads, readJoin(u))
    .where(visible(u));
  return { unread: r?.unread ?? 0, latest: r?.latest ? new Date(r.latest).toISOString() : null };
}

/** The thread and its messages, oldest first, or null if it does not exist or the user may not see it. */
export async function getThread(u: CurrentUser, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const t = await db.query.messageThreads.findFirst({ where: and(eq(schema.messageThreads.id, id), visible(u)) });
  if (!t) return null;
  const [lic, msgs] = await Promise.all([
    db.query.licensees.findFirst({ where: eq(schema.licensees.id, t.licenseeId) }),
    db.select().from(schema.messages).where(eq(schema.messages.threadId, id)).orderBy(schema.messages.createdAt),
  ]);
  return { thread: t, licenseeName: lic?.name ?? t.licenseeId, messages: msgs };
}

export async function markRead(u: CurrentUser, threadId: string) {
  await db.insert(schema.messageReads).values({ threadId, userId: u.uid, readAt: new Date() })
    .onConflictDoUpdate({ target: [schema.messageReads.threadId, schema.messageReads.userId], set: { readAt: new Date() } });
}

/** e.g. "24-Dec-2026 14:05", in Lagos time like the rest of the Hub. */
export function when(d: Date | string): string {
  const x = new Date(d);
  const date = x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Lagos" }).replace(/ /g, "-");
  const time = x.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
  return `${date} ${time}`;
}
