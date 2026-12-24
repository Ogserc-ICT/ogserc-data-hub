"use client";
import { useActionState, useEffect, useRef } from "react";
import { reply, type MessageState } from "../actions";

export default function ReplyForm({ threadId, bodyMax, closed }: { threadId: string; bodyMax: number; closed: boolean }) {
  const [state, action, pending] = useActionState<MessageState, FormData>(reply, {});
  const form = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);
  // Clear the box once a reply has been sent.
  useEffect(() => {
    if (wasPending.current && !pending && !state.error) form.current?.reset();
    wasPending.current = pending;
  }, [pending, state]);
  return (
    <form ref={form} action={action} className="card message-form">
      <input type="hidden" name="threadId" value={threadId} />
      <div className="field">
        <label htmlFor="reply-body">Reply</label>
        <textarea id="reply-body" name="body" required rows={5} maxLength={bodyMax} />
        {closed && <span className="hint">This conversation is closed. Replying reopens it.</span>}
      </div>
      {state.error && <p className="notice err" role="alert">{state.error}</p>}
      <div className="row-end"><button className="primary" type="submit" disabled={pending}>{pending ? "Sending…" : "Send reply"}</button></div>
    </form>
  );
}
