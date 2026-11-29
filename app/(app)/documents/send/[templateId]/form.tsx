"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send, X, Eye } from "lucide-react";
import { sendFromTemplate } from "@/app/actions/documents";
import { Picker, type PickOption } from "@/components/picker";
import { fillTemplate, autoValues } from "@/lib/documents";
import { Alert } from "@/components/ui";

type Person = { id: string; name: string; department: string | null; email: string | null };

export function SendFromTemplate({ template, blanks, people, org, today }:
  { template: { id: string; title: string; body: string }; blanks: string[]; people: Person[]; org: string; today: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [title, setTitle] = useState(template.title);
  const [message, setMessage] = useState("");
  const [due, setDue] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const byId = new Map(people.map((p) => [p.id, p]));
  const ids = picked.map((k) => k.slice(2));
  const options: PickOption[] = people.map((p) => ({ key: `u:${p.id}`, label: p.name, sub: p.department ?? p.email ?? "", kind: "user" }));
  const set = (uid: string, b: string, v: string) => setValues({ ...values, [uid]: { ...values[uid], [b]: v } });
  const missing = ids.reduce((n, uid) => n + blanks.filter((b) => !(values[uid]?.[b] ?? "").trim()).length, 0);
  // "same for everyone": copy the first person's value down the column
  const fillDown = (b: string) => { const v = values[ids[0]]?.[b] ?? ""; setValues(Object.fromEntries(ids.map((uid) => [uid, { ...values[uid], [b]: v }]))); };
  const pv = preview ? byId.get(preview) : null;

  return (
    <div className="space-y-6">
      {err && <Alert kind="error">{err}</Alert>}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">1. Who receives it</h2>
        <Picker options={options} selected={picked} onChange={setPicked} placeholder="Add people…" />
      </section>

      {ids.length > 0 && (
        <section className="card p-5">
          <h2 className="font-semibold">2. Their details</h2>
          <p className="mb-3 mt-1 text-sm text-ink-mute">{blanks.length ? "Fill in the blanks for each person. Name, Department, Email and Date fill in by themselves." : "This template has no blanks to fill — everyone gets the same text with their own name."}</p>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Person</th>{blanks.map((b) => <th key={b}>{b}{ids.length > 1 && <button type="button" className="ml-2 text-xs font-normal text-brand-700 hover:underline" onClick={() => fillDown(b)} title={`Use ${ids.length > 0 ? byId.get(ids[0])?.name.split(" ")[0] : ""}'s value for everyone`}>same for all</button>}</th>)}<th></th></tr></thead>
              <tbody>{ids.map((uid) => { const p = byId.get(uid)!; return (
                <tr key={uid}>
                  <td className="whitespace-nowrap"><p className="font-medium">{p.name}</p><p className="text-xs text-ink-mute">{p.department ?? ""}</p></td>
                  {blanks.map((b) => <td key={b}><input className="input min-w-[150px] py-1.5" value={values[uid]?.[b] ?? ""} onChange={(e) => set(uid, b, e.target.value)}
                    aria-label={`${b} for ${p.name}`} placeholder={/date/i.test(b) ? "e.g. 1 January 2027" : /salary/i.test(b) ? "e.g. LKR 185,000" : ""} /></td>)}
                  <td className="whitespace-nowrap text-right">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setPreview(uid)} aria-label={`Preview for ${p.name}`}><Eye className="h-3.5 w-3.5" /> Preview</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setPicked(picked.filter((k) => k !== `u:${uid}`))} aria-label={`Remove ${p.name}`}><X className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>); })}</tbody>
            </table>
          </div>
        </section>)}

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">{ids.length ? "3" : "2"}. Message</h2>
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <div><label className="label" htmlFor="st">Title they see</label><input id="st" className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label className="label" htmlFor="sd">Sign by <span className="font-normal text-ink-mute">(optional)</span></label><input id="sd" type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></div>
        </div>
        <div><label className="label" htmlFor="sm">Message <span className="font-normal text-ink-mute">(optional)</span></label>
          <textarea id="sm" rows={2} className="input" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Welcome aboard! Please read and sign your letter of appointment." /></div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary px-6 py-3 text-base" disabled={pending || !ids.length || missing > 0} onClick={() => start(async () => {
          setErr(null);
          const r = await sendFromTemplate({ templateId: template.id, title, message, dueOn: due, people: ids.map((uid) => ({ userId: uid, values: values[uid] ?? {} })) });
          if ("error" in r && r.error) { setErr(r.error); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
          if ("id" in r) router.push(`/documents/${r.id}?sent=${r.sent}`);
        })}><Send className="h-4 w-4" /> {pending ? "Sending…" : `Send ${ids.length || ""} personalised ${ids.length === 1 ? "copy" : "copies"}`}</button>
        {missing > 0 && <p className="text-sm text-amber-800">{missing} blank{missing === 1 ? "" : "s"} still to fill in.</p>}
      </div>

      {pv && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/50 p-4 sm:p-10" onClick={() => setPreview(null)} role="dialog" aria-modal="true" aria-label={`Preview for ${pv.name}`}>
          <div className="w-full max-w-2xl rounded-xl bg-white p-8 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-ink-mute">{org}</p><p className="text-xl font-bold">{title}</p></div>
              <button className="btn-ghost btn-sm" onClick={() => setPreview(null)} aria-label="Close"><X className="h-5 w-5" /></button></div>
            <div className="mb-4 h-0.5 bg-brand-600" />
            <div className="whitespace-pre-wrap text-[14px] leading-relaxed">{fillTemplate(template.body, { ...autoValues(pv, org, today), ...values[pv.id] })}</div>
          </div>
        </div>)}
    </div>
  );
}
