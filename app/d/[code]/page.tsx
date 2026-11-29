import { ShieldCheck, ShieldX } from "lucide-react";
import { rootSql } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { PublicShell } from "@/components/public-shell";

export const metadata = { title: "Check a signature", robots: { index: false } };

/** QR on a signed document's certificate: confirms who signed what and when — never shows the document itself. */
export default async function VerifySignature({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const limited = !(await rateLimit(`dverify:${await clientIp()}`, 60, 600));
  const [r] = limited ? [] : await rootSql()<{ title: string; org: string; signed_name: string; signed_at: Date; original_hash: string; tz: string }[]>`
    select d.title, p.name as org, r.signed_name, r.signed_at, d.original_hash, p.time_zone as tz
    from sign_requests r join sign_documents d on d.id = r.document_id join properties p on p.id = r.property_id
    where r.verify_code = ${code} and r.status = 'signed'`;
  return (
    <PublicShell>
      <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-black/5">
        {r ? (<>
          <ShieldCheck className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-3 text-xl font-bold">Genuine signature</h1>
          <dl className="mt-5 space-y-2 text-left text-sm">
            <div><dt className="text-ink-mute">Document</dt><dd className="font-medium">{r.title}</dd></div>
            <div><dt className="text-ink-mute">Organisation</dt><dd className="font-medium">{r.org}</dd></div>
            <div><dt className="text-ink-mute">Signed by</dt><dd className="font-medium">{r.signed_name}</dd></div>
            <div><dt className="text-ink-mute">Signed on</dt><dd className="font-medium">{fmtDate(r.signed_at, true, r.tz)}</dd></div>
            <div><dt className="text-ink-mute">Document fingerprint</dt><dd className="break-all font-mono text-xs">{r.original_hash}</dd></div>
          </dl>
          <p className="mt-4 text-xs text-ink-mute">Compare the fingerprint with the one on the certificate page. If they differ, the document was changed.</p>
        </>) : (<>
          <ShieldX className="mx-auto h-14 w-14 text-red-600" />
          <h1 className="mt-3 text-xl font-bold">{limited ? "Too many checks" : "Not found"}</h1>
          <p className="mt-2 text-sm text-ink-mute">{limited ? "Please try again in a few minutes." : "No signed document has this verification code."}</p>
        </>)}
      </div>
    </PublicShell>
  );
}
