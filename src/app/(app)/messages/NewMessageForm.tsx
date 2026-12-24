"use client";
import { useActionState, useState } from "react";
import { startThread, type MessageState } from "./actions";

/** licensees: the Commission's choice of recipient; empty for a licensee's user, who always writes to the Commission. */
export default function NewMessageForm({ licensees, subjectMax, bodyMax, to, preset }: {
  licensees: { id: string; name: string }[]; subjectMax: number; bodyMax: number; to: string; preset?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<MessageState, FormData>(startThread, {});
  if (!open) return <div><button className="primary" type="button" onClick={() => setOpen(true)}>New message</button></div>;
  return (
    <form action={action} className="card message-form">
      <h3>New message to {licensees.length ? "a licensee" : to}</h3>
      {licensees.length > 0 && (
        <div className="field">
          <label htmlFor="nm-lic">To</label>
          <select id="nm-lic" name="licenseeId" required defaultValue={preset ?? ""}>
            <option value="" disabled>Choose a licensee</option>
            {licensees.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="nm-subject">Subject</label>
        <input id="nm-subject" name="subject" required minLength={3} maxLength={subjectMax} placeholder="e.g. April feeder return: nominated energy" />
      </div>
      <div className="field">
        <label htmlFor="nm-body">Message</label>
        <textarea id="nm-body" name="body" required rows={6} maxLength={bodyMax} />
      </div>
      {state.error && <p className="notice err" role="alert">{state.error}</p>}
      <div className="row-end">
        <button type="button" onClick={() => setOpen(false)} disabled={pending}>Cancel</button>
        <button className="primary" type="submit" disabled={pending}>{pending ? "Sending…" : "Send"}</button>
      </div>
    </form>
  );
}
