import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { BODY_MAX, SUBJECT_MAX, listThreads, when } from "@/lib/messages";
import NewMessageForm from "./NewMessageForm";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const lics = user.isCommission ? await db.select({ id: schema.licensees.id, name: schema.licensees.name }).from(schema.licensees).where(eq(schema.licensees.active, true)).orderBy(asc(schema.licensees.sortOrder), asc(schema.licensees.name)) : [];
  const licenseeId = typeof sp.licensee === "string" && lics.some((l) => l.id === sp.licensee) ? sp.licensee : undefined;
  const status = sp.status === "closed" ? "closed" : sp.status === "all" ? undefined : "open";
  const threads = await listThreads(user, { licenseeId, status });
  const them = user.isCommission ? "licensees" : "the Commission";
  return (
    <section className="view">
      <div className="card-head">
        <div>
          <h2>Messages</h2>
          <p className="sub">{user.isCommission
            ? "Conversations with licensees. Each one is with one licensee, and every user of that licensee can read and reply to it, as can every Commission user."
            : "Write to the Commission here instead of by email, about a return, a query or anything else. Everyone in your organisation with a Hub account, and the Commission's staff, can read and reply to your conversations."}</p>
        </div>
      </div>
      <NewMessageForm licensees={lics} subjectMax={SUBJECT_MAX} bodyMax={BODY_MAX} to={them} preset={licenseeId} />
      <form className="filters" method="get">
        {user.isCommission && (
          <label className="ctl" htmlFor="flic">Licensee
            <select id="flic" name="licensee" defaultValue={licenseeId ?? ""}>
              <option value="">All</option>
              {lics.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        )}
        <label className="ctl" htmlFor="fst">Show
          <select id="fst" name="status" defaultValue={status ?? "all"}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </select>
        </label>
        <button type="submit">Apply</button>
      </form>
      <div className="card">
        {threads.length ? (
          <div className="scroll">
            <table>
              <thead><tr><th>Subject</th>{user.isCommission && <th>Licensee</th>}<th>Last message</th><th className="n">Messages</th><th>Status</th></tr></thead>
              <tbody>
                {threads.map((t) => (
                  <tr key={t.id} className={t.unread ? "unread" : undefined}>
                    <td>
                      <Link href={`/messages/${t.id}`}>{t.subject}</Link>
                      {t.unread && <span className="new-dot" aria-label="Unread" title="Unread" />}
                    </td>
                    {user.isCommission && <td>{t.licenseeName}</td>}
                    <td style={{ whiteSpace: "nowrap" }}>{t.lastMessageBy === "commission" ? "Commission" : user.isCommission ? "Licensee" : "Your organisation"} · {when(t.lastMessageAt)}</td>
                    <td className="n num">{t.messageCount}</td>
                    <td><span className={`pill ${t.status === "closed" ? "s-missing" : t.lastMessageBy === (user.isCommission ? "licensee" : "commission") ? "s-flagged" : "s-received"}`}>{t.status === "closed" ? "Closed" : t.lastMessageBy === (user.isCommission ? "licensee" : "commission") ? "Awaiting your reply" : "Open"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">{status === "open" ? `No open conversations with ${them}.` : "No conversations match."} {status !== undefined && <Link href={`/messages?status=all${licenseeId ? `&licensee=${licenseeId}` : ""}`}>Show all</Link>}</div>
        )}
      </div>
    </section>
  );
}
