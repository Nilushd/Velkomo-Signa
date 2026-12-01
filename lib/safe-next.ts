/** Only same-site paths: "/x" — never "//host", "/\\host" or anything with a scheme. */
export function safeNext(next: string | null | undefined, fallback = "/") {
  const n = String(next ?? "");
  if (!n.startsWith("/") || n.startsWith("//") || n.startsWith("/\\") || /[\u0000-\u001f\\]/.test(n)) return fallback;
  return n;
}
