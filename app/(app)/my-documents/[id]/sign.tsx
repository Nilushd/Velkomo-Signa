"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PenLine } from "lucide-react";
import { SignaturePad } from "@/components/signature-pad";
import { signDocument, declineDocument } from "@/app/actions/documents";
import { Alert } from "@/components/ui";

export function SignPanel({ requestId, defaultName }: { requestId: string; defaultName: string }) {
  const [name, setName] = useState(defaultName);
  const [sig, setSig] = useState("");
  const [agree, setAgree] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <section className="card mt-5 space-y-4 p-5" id="sign">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><PenLine className="h-5 w-5 text-brand-600" /> Sign this document</h2>
      {err && <Alert kind="error">{err}</Alert>}
      {!declining ? (<>
        <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr]">
          <div><label className="label" htmlFor="sn">Your full name</label><input id="sn" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            <p className="help">Exactly as it should appear on the signed document.</p></div>
          <div><p className="label">Your signature</p><SignaturePad value={sig} onChange={setSig} />
            <p className="help">Draw with your finger, pen or mouse.</p></div>
        </div>
        <label className="flex items-start gap-3 rounded-lg bg-ink-wash/70 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-label="I agree to sign electronically" />
          <span>I have read this document and agree to its terms. I agree to sign it electronically, and that my electronic signature is as valid as my handwritten one.</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary px-6 py-3 text-base" disabled={pending || !agree || !sig || name.trim().length < 3} onClick={() => start(async () => {
            setErr(null); const r = await signDocument(requestId, { name, signature: sig, agree });
            if ("error" in r && r.error) { setErr(r.error); return; } router.refresh(); window.scrollTo({ top: 0, behavior: "smooth" });
          })}>{pending ? "Signing…" : "Sign and submit"}</button>
          <button className="btn-ghost" onClick={() => setDeclining(true)}>I don&apos;t want to sign</button>
        </div>
        <p className="text-xs text-ink-mute">The time, a shortened IP address and your device are recorded on a signature certificate added to the end of the document.</p>
      </>) : (<>
        <label className="label" htmlFor="dr">Why aren&apos;t you signing?</label>
        <textarea id="dr" rows={3} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The start date is wrong — it should be 1 March." />
        <div className="flex gap-2">
          <button className="btn-danger" disabled={pending || !reason.trim()} onClick={() => start(async () => {
            const r = await declineDocument(requestId, reason); if ("error" in r && r.error) { setErr(r.error); return; } router.refresh();
          })}>Decline to sign</button>
          <button className="btn-ghost" onClick={() => setDeclining(false)}>Back</button>
        </div>
      </>)}
    </section>
  );
}
