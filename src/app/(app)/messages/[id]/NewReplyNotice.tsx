"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NO_ACTIVITY_HEADER } from "@/lib/activity";

/**
 * Checks every 20 seconds, while the tab is visible, whether a newer message has arrived in this conversation, and offers
 * to show it. Checking is not activity, so it does not keep an idle session alive; showing the message is.
 */
export default function NewReplyNotice({ threadId, since }: { threadId: string; since: string }) {
  const [fresh, setFresh] = useState(false);
  const router = useRouter();
  useEffect(() => {
    setFresh(false);
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/messages/unread?thread=${threadId}`, { cache: "no-store", headers: { [NO_ACTIVITY_HEADER]: "1" } });
        if (!r.ok) return;
        const j = (await r.json()) as { thread?: string | null };
        if (j.thread && new Date(j.thread) > new Date(since)) setFresh(true);
      } catch { /* try again next time */ }
    };
    const id = window.setInterval(check, 20_000);
    return () => window.clearInterval(id);
  }, [threadId, since]);
  if (!fresh) return null;
  return (
    <p className="notice" role="status">
      A new message has arrived. <button type="button" className="linkbtn" onClick={() => router.refresh()}>Show it</button>
    </p>
  );
}
