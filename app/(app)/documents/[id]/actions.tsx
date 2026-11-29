"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Ban } from "lucide-react";
import { remindDocument, cancelDocument } from "@/app/actions/documents";

export function DocAdminActions({ id, waiting }: { id: string; waiting: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      {waiting > 0 && <button className="btn-secondary" disabled={pending} onClick={() => start(async () => {
        const r = await remindDocument(id); setMsg("count" in r ? (r.count ? `Reminder sent to ${r.count}.` : "Everyone waiting was reminded in the last 12 hours.") : r.error ?? null);
      })}><Bell className="h-4 w-4" /> Remind {waiting}</button>}
      <button className="btn-ghost" disabled={pending} onClick={() => { if (confirm("Withdraw this document? People who haven't signed can no longer sign it. Signed copies are kept.")) start(async () => { await cancelDocument(id); router.refresh(); }); }}><Ban className="h-4 w-4" /> Withdraw</button>
      {msg && <span className="self-center text-sm text-ink-mute" aria-live="polite">{msg}</span>}
    </>
  );
}
