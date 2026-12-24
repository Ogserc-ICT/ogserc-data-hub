import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/auth";
import { unreadSummary } from "@/lib/messages";

export const dynamic = "force-dynamic";

/**
 * For the Messages badge and an open conversation: unread conversations, the newest message time,
 * and with ?thread=<id> that conversation's newest message time. Pages send it as background requests, not activity.
 */
export async function GET(req: Request) {
  const me = await currentUser();
  if (!me) return new Response(null, { status: 401 });
  const s = await unreadSummary(me);
  const threadId = new URL(req.url).searchParams.get("thread");
  let thread: string | null = null;
  if (threadId && /^[0-9a-f-]{36}$/i.test(threadId)) {
    const t = await db.query.messageThreads.findFirst({
      where: and(eq(schema.messageThreads.id, threadId), me.isCommission ? undefined : eq(schema.messageThreads.licenseeId, me.lic ?? "")),
      columns: { lastMessageAt: true },
    });
    thread = t?.lastMessageAt.toISOString() ?? null;
  }
  return Response.json({ ...s, thread }, { headers: { "cache-control": "no-store" } });
}
