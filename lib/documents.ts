/** Kinds of documents sent for e-signature. */
export const DOC_KINDS = { contract: "Contract", employment_letter: "Employment letter", policy: "Policy", other: "Document" } as const;
export type DocKind = keyof typeof DOC_KINDS;

/** Blanks in a template: {{Position}}, {{Start date}} … */
const BLANK = /\{\{\s*([^{}]{1,40}?)\s*\}\}/g;
/** Filled in from each person's record — the admin doesn't type these. */
export const AUTO_BLANKS = ["Name", "Department", "Email", "Organisation", "Date"] as const;
const norm = (s: string) => s.trim().replace(/\s+/g, " ");
export const isAuto = (b: string) => AUTO_BLANKS.some((a) => a.toLowerCase() === norm(b).toLowerCase());

/** Every distinct blank, in the order it first appears. */
export function blanksIn(body: string) {
  const out: string[] = [];
  for (const m of body.matchAll(BLANK)) { const n = norm(m[1]); if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n); }
  return out;
}
/** Blanks the admin fills in for each person. */
export const customBlanks = (body: string) => blanksIn(body).filter((b) => !isAuto(b));

export function fillTemplate(body: string, values: Record<string, string>) {
  const lower = Object.fromEntries(Object.entries(values).map(([k, v]) => [norm(k).toLowerCase(), v]));
  return body.replace(BLANK, (all, k) => { const v = lower[norm(k).toLowerCase()]; return v !== undefined && v !== "" ? v : all; });
}

export function autoValues(p: { name: string; department: string | null; email: string | null }, org: string, today: string): Record<string, string> {
  return { Name: p.name, Department: p.department ?? "", Email: p.email ?? "", Organisation: org, Date: today };
}
