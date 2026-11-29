import clsx from "clsx";

const S: Record<string, [string, string]> = {
  pending: ["Waiting", "bg-amber-50 text-amber-800 ring-amber-200"],
  signed: ["Signed", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  declined: ["Declined", "bg-red-50 text-red-700 ring-red-200"],
  cancelled: ["Withdrawn", "bg-slate-100 text-slate-600 ring-slate-300"],
};
export function DocStatus({ status }: { status: string }) {
  const [l, c] = S[status] ?? S.pending;
  return <span className={clsx("badge whitespace-nowrap ring-1", c)}>{l}</span>;
}

/** "3 of 5 signed" bar. */
export function SignProgress({ signed, total }: { signed: number; total: number }) {
  const pct = total ? Math.round((signed / total) * 100) : 0;
  return (
    <div className="min-w-[120px]">
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-wash"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-xs text-ink-mute">{signed} of {total} signed</p>
    </div>
  );
}
