"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { confirmSubmission, discardSubmission, type ConfirmState } from "../actions";

export type ToExplain = { code: string; message: string; cases: number };

export default function ConfirmButtons({ id, blocked, explain = [], min, max }: { id: string; blocked: string | null; explain?: ToExplain[]; min: number; max: number }) {
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmSubmission, {});
  // Held in state, because the form is reset after each attempt and a refused filing must not lose the text.
  const [text, setText] = useState<Record<string, string>>({});
  if (state.done) return <p className="notice" role="status">{state.done} <Link href={`/submissions/${id}`}>View the submission</Link></p>;
  const asking = !blocked && explain.length > 0;
  return (
    <>
      <form id={`file-${id}`} action={action}>
        <input type="hidden" name="id" value={id} />
        {asking && (
          <div className="fields">
            <p className="sub small" style={{ gridColumn: "1 / -1" }}>If a flagged figure is wrong, correct the workbook and upload it again. If it is right, explain it here. The Commission reviews every explanation and may query it.</p>
            {explain.map((x) => (
              <div className="field" key={x.code} style={{ gridColumn: "1 / -1" }}>
                <label htmlFor={`${id}-${x.code}`}>{x.message} ({x.cases} case{x.cases > 1 ? "s" : ""})</label>
                <textarea id={`${id}-${x.code}`} name={`explain:${x.code}`} rows={3} required minLength={min} maxLength={max}
                  value={text[x.code] ?? ""} onChange={(e) => { const v = e.target.value; setText((t) => ({ ...t, [x.code]: v })); }} />
                <span className="hint">Say why the figures are correct.{x.cases > 1 ? " This covers every case listed above; name the rows if the reasons differ." : ""}</span>
              </div>
            ))}
          </div>
        )}
      </form>
      <div className="actions" style={{ alignItems: "center" }}>
        <button className="primary" type="submit" form={`file-${id}`} disabled={pending || !!blocked}>{pending ? "Filing…" : asking ? "Submit with explanation" : "Confirm and file"}</button>
        <form action={discardSubmission}>
          <input type="hidden" name="id" value={id} />
          <button type="submit">Discard</button>
        </form>
        {blocked && <span className="legend" style={{ color: "var(--bad)" }}>{blocked}</span>}
        {state.error && <span className="legend" style={{ color: "var(--bad)" }} role="alert">{state.error}</span>}
      </div>
    </>
  );
}
