/**
 * Stops "formula injection": a submitted answer like =HYPERLINK(...) or +cmd|... would run as a formula when a
 * reviewer opens the export in Excel. Text starting with = + - @ (or a tab/CR) gets a leading apostrophe,
 * so spreadsheets show it as plain text. Numbers stay numbers.
 */
export function cellSafe(v: unknown): unknown {
  if (typeof v !== "string") return v;
  return /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? "'" + v : v;
}
export const rowSafe = <T extends Record<string, unknown>>(r: T): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [cellSafe(k) as string, cellSafe(v)])) as T;
