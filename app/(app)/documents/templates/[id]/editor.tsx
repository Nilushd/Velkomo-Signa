"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Send, Trash2 } from "lucide-react";
import { saveTemplate, archiveTemplate } from "@/app/actions/documents";
import { AUTO_BLANKS, blanksIn, isAuto, type DocKind } from "@/lib/documents";
import { Alert } from "@/components/ui";

/** Splits text into plain parts and {{blanks}} so the preview can highlight them. */
function Preview({ body, org }: { body: string; org: string }) {
  const parts = body.split(/(\{\{[^{}]{1,40}?\}\})/g);
  const sample: Record<string, string> = { name: "Ruwan Perera", department: "Finance", email: "ruwan@example.com", organisation: org, date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) };
  return (
    <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink">
      {parts.map((p, i) => {
        const m = /^\{\{\s*(.+?)\s*\}\}$/.exec(p);
        if (!m) return <span key={i}>{p}</span>;
        const auto = isAuto(m[1]);
        return <mark key={i} className={auto ? "rounded bg-brand-50 px-1 text-brand-800" : "rounded bg-amber-100 px-1 text-amber-900"} title={auto ? "Filled in automatically" : "You fill this in for each person"}>
          {auto ? sample[m[1].trim().toLowerCase()] ?? m[1] : m[1]}</mark>;
      })}
    </div>
  );
}

export function TemplateEditor({ initial, org }: { initial: { id: string | null; title: string; kind: DocKind; body: string }; org: string }) {
  const [id, setId] = useState(initial.id);
  const [title, setTitle] = useState(initial.title);
  const [kind, setKind] = useState<DocKind>(initial.kind);
  const [body, setBody] = useState(initial.body);
  const [newBlank, setNewBlank] = useState("");
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const ta = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const blanks = blanksIn(body);

  function insert(name: string) {
    const el = ta.current; const tag = `{{${name}}}`;
    if (!el) { setBody(body + tag); return; }
    const a = el.selectionStart ?? body.length, b = el.selectionEnd ?? a;
    const next = body.slice(0, a) + tag + body.slice(b); setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length); });
  }
  const save = (thenSend: boolean) => start(async () => {
    const r = await saveTemplate(id, { title, kind, body });
    if ("error" in r && r.error) { setMsg({ kind: "error", text: r.error }); return; }
    if ("id" in r && r.id) { setId(r.id); setMsg({ kind: "success", text: "Template saved." });
      if (thenSend) router.push(`/documents/send/${r.id}`); else if (!id) router.replace(`/documents/templates/${r.id}`); }
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <div className="card space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_190px]">
            <div><label className="label" htmlFor="tt">Template name</label><input id="tt" className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div><label className="label" htmlFor="tk">Type</label>
              <select id="tk" className="input" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>
                <option value="employment_letter">Employment letter</option><option value="contract">Contract</option><option value="policy">Policy</option><option value="other">Other</option>
              </select></div>
          </div>
          <div>
            <p className="label">Insert a blank</p>
            <div className="flex flex-wrap gap-1.5">
              {AUTO_BLANKS.map((b) => <button key={b} type="button" onClick={() => insert(b)} className="rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100">{b}</button>)}
              {blanks.filter((b) => !isAuto(b)).map((b) => <button key={b} type="button" onClick={() => insert(b)} className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">{b}</button>)}
              <span className="flex items-center gap-1">
                <input className="input w-36 py-1 text-xs" placeholder="New blank, e.g. Salary" value={newBlank} onChange={(e) => setNewBlank(e.target.value)} aria-label="New blank name"
                  onKeyDown={(e) => { if (e.key === "Enter" && newBlank.trim()) { e.preventDefault(); insert(newBlank.trim()); setNewBlank(""); } }} />
                <button type="button" className="btn-ghost btn-sm" disabled={!newBlank.trim()} onClick={() => { insert(newBlank.trim()); setNewBlank(""); }} aria-label="Insert new blank"><Plus className="h-4 w-4" /></button>
              </span>
            </div>
            <p className="help"><span className="rounded bg-brand-50 px-1 text-brand-800">Blue</span> blanks fill in by themselves; <span className="rounded bg-amber-50 px-1 text-amber-900">amber</span> ones you type for each person when sending.</p>
          </div>
          <div><label className="label" htmlFor="tb">Letter</label>
            <textarea ref={ta} id="tb" rows={20} className="input font-[inherit] leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={pending} onClick={() => save(true)}><Send className="h-4 w-4" /> Save &amp; send</button>
          <button className="btn-secondary" disabled={pending} onClick={() => save(false)}><Save className="h-4 w-4" /> Save template</button>
          {id && <button className="btn-ghost ml-auto" disabled={pending} onClick={() => { if (confirm("Delete this template? Documents already sent are kept.")) start(async () => { await archiveTemplate(id); router.push("/documents/templates"); }); }}><Trash2 className="h-4 w-4" /> Delete</button>}
        </div>
      </div>
      <div className="lg:sticky lg:top-6 lg:h-fit">
        <p className="mb-2 text-sm font-medium text-ink-soft">Preview</p>
        <div className="rounded-xl bg-white p-8 shadow-card ring-1 ring-ink-line">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-mute">{org}</p>
          <p className="mt-1 text-xl font-bold">{title}</p>
          <div className="mb-4 mt-2 h-0.5 bg-brand-600" />
          <Preview body={body} org={org} />
        </div>
      </div>
    </div>
  );
}
