"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { BODY_MAX, SUBJECT_MAX, getThread, markRead, sideOf } from "@/lib/messages";

export type MessageState = { error?: string };

const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);

/** Starts a conversation. A licensee's user writes to the Commission; a Commission user chooses the licensee. */
export async function startThread(_: MessageState, form: FormData): Promise<MessageState> {
  const me = await requireUser();
  if (me.mcp) return { error: "Set a new password first." };
  const subject = clean(form.get("subject"), SUBJECT_MAX).replace(/\s+/g, " ");
  const body = clean(form.get("body"), BODY_MAX);
  const licenseeId = me.isCommission ? String(form.get("licenseeId") ?? "") : me.lic;
  if (!licenseeId) return { error: "Choose the licensee to write to." };
  if (subject.length < 3) return { error: "Give the message a subject." };
  if (!body) return { error: "Write your message." };
  const lic = await db.query.licensees.findFirst({ where: and(eq(schema.licensees.id, licenseeId), eq(schema.licensees.active, true)) });
  if (!lic) return { error: "That licensee is not active in the Hub." };
  const side = sideOf(me);
  const id = await db.transaction(async (tx) => {
    const [t] = await tx.insert(schema.messageThreads).values({ licenseeId, subject, startedBy: side, lastMessageBy: side }).returning({ id: schema.messageThreads.id });
    await tx.insert(schema.messages).values({ threadId: t.id, authorId: me.uid, authorName: me.name, side, body });
    return t.id;
  });
  await markRead(me, id);
  await audit({
    action: "message.thread_started", actor: me, licenseeId, target: { type: "message_thread", id },
    summary: me.isCommission ? `Wrote to ${lic.name}: ${subject}` : `Wrote to the Commission: ${subject}`, details: { subject, length: body.length },
  });
  revalidatePath("/", "layout");
  redirect(`/messages/${id}`);
}

/** Replies to a conversation. A reply to a closed conversation reopens it. */
export async function reply(_: MessageState, form: FormData): Promise<MessageState> {
  const me = await requireUser();
  if (me.mcp) return { error: "Set a new password first." };
  const id = String(form.get("threadId") ?? "");
  const body = clean(form.get("body"), BODY_MAX);
  if (!body) return { error: "Write your reply." };
  const found = await getThread(me, id);
  if (!found) return { error: "This conversation no longer exists." };
  const side = sideOf(me);
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schema.messages).values({ threadId: id, authorId: me.uid, authorName: me.name, side, body, createdAt: now });
    await tx.update(schema.messageThreads).set({ lastMessageAt: now, lastMessageBy: side, status: "open" }).where(eq(schema.messageThreads.id, id));
  });
  await markRead(me, id);
  await audit({
    action: "message.sent", actor: me, licenseeId: found.thread.licenseeId, target: { type: "message_thread", id },
    summary: `Replied in "${found.thread.subject}"${found.thread.status === "closed" ? " (reopened it)" : ""}`, details: { subject: found.thread.subject, length: body.length },
  });
  revalidatePath("/", "layout");
  return {};
}

/** Marks a conversation dealt with, or reopens it. Either side may do either. */
export async function setThreadStatus(form: FormData) {
  const me = await requireUser();
  const id = String(form.get("threadId") ?? "");
  const status = form.get("status") === "closed" ? "closed" : "open";
  const found = await getThread(me, id);
  if (!found || found.thread.status === status) return;
  await db.update(schema.messageThreads).set({ status }).where(eq(schema.messageThreads.id, id));
  await audit({
    action: status === "closed" ? "message.thread_closed" : "message.thread_reopened", actor: me, licenseeId: found.thread.licenseeId,
    target: { type: "message_thread", id }, summary: `${status === "closed" ? "Closed" : "Reopened"} the conversation "${found.thread.subject}"`,
  });
  revalidatePath("/", "layout");
}
