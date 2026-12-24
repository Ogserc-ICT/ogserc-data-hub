import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { BODY_MAX, getThread, markRead, when } from "@/lib/messages";
import { setThreadStatus } from "../actions";
import ReplyForm from "./ReplyForm";
import NewReplyNotice from "./NewReplyNotice";

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const found = await getThread(user, id);
  if (!found) notFound();
  const { thread: t, licenseeName, messages } = found;
  await markRead(user, t.id);
  const mine = user.isCommission ? "commission" : "licensee";
  return (
    <section className="view">
      <div className="card-head">
        <div>
          <p className="eyebrow"><Link href="/messages">Messages</Link> · {user.isCommission ? licenseeName : "Conversation with the Commission"}</p>
          <h2>{t.subject}</h2>
          <p className="sub">Started {when(t.createdAt)} by {t.startedBy === "commission" ? "the Commission" : licenseeName}. <span className={`pill ${t.status === "closed" ? "s-missing" : "s-received"}`}>{t.status === "closed" ? "Closed" : "Open"}</span></p>
        </div>
        <form action={setThreadStatus}>
          <input type="hidden" name="threadId" value={t.id} />
          <input type="hidden" name="status" value={t.status === "closed" ? "open" : "closed"} />
          <button type="submit">{t.status === "closed" ? "Reopen" : "Close conversation"}</button>
        </form>
      </div>
      <ol className="thread" aria-label="Messages">
        {messages.map((m) => (
          <li key={m.id} className={`msg ${m.side === mine ? "mine" : "theirs"}`}>
            <div className="msg-head"><b>{m.authorName}</b> <span className="muted">{m.side === "commission" ? "OGSERC" : licenseeName} · {when(m.createdAt)}</span></div>
            <div className="msg-body">{m.body}</div>
          </li>
        ))}
      </ol>
      <NewReplyNotice threadId={t.id} since={t.lastMessageAt.toISOString()} />
      <ReplyForm threadId={t.id} bodyMax={BODY_MAX} closed={t.status === "closed"} />
    </section>
  );
}
