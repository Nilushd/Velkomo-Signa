import { readFileSync } from "fs";
import path from "path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";

const C = { ink: rgb(0.06, 0.11, 0.2), soft: rgb(0.23, 0.29, 0.4), mute: rgb(0.4, 0.45, 0.56), line: rgb(0.83, 0.86, 0.92), blue: rgb(0.15, 0.39, 0.92) };
const A4: [number, number] = [595.28, 841.89];
const M = 56;

function fonts() {
  const dir = path.join(process.cwd(), "assets/fonts");
  return { regular: readFileSync(path.join(dir, "DejaVuSans.ttf")), bold: readFileSync(path.join(dir, "DejaVuSans-Bold.ttf")) };
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    if (!para.trim()) { out.push(""); continue; }
    let line = "";
    for (const w of para.split(/\s+/)) {
      const t = line ? line + " " + w : w;
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

/** The document people are asked to sign, as PDF bytes: the uploaded PDF, or a typed letter laid out on A4. */
export async function documentPdf(opts: { title: string; org: string; body?: string | null; pdf?: Uint8Array | null }): Promise<Uint8Array> {
  if (opts.pdf) return opts.pdf;
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit);
  const f = fonts(); const font = await doc.embedFont(f.regular, { subset: true }); const bold = await doc.embedFont(f.bold, { subset: true });
  let page = doc.addPage(A4); let y = A4[1] - M;
  page.drawText(opts.org.toUpperCase(), { x: M, y, size: 9, font: bold, color: C.mute }); y -= 26;
  for (const l of wrap(opts.title, bold, 18, A4[0] - 2 * M)) { page.drawText(l, { x: M, y, size: 18, font: bold, color: C.ink }); y -= 24; }
  page.drawLine({ start: { x: M, y: y + 6 }, end: { x: A4[0] - M, y: y + 6 }, thickness: 1.2, color: C.blue }); y -= 18;
  for (const l of wrap(opts.body ?? "", font, 11, A4[0] - 2 * M)) {
    if (y < M + 20) { page = doc.addPage(A4); y = A4[1] - M; }
    if (l) page.drawText(l, { x: M, y, size: 11, font, color: C.ink });
    y -= 16;
  }
  doc.setTitle(opts.title);
  return doc.save();
}

export interface SignInfo {
  title: string; org: string; signerName: string; signerEmail: string | null; signedAt: string; viewedAt: string | null; sentAt: string; sentBy: string;
  ip: string | null; device: string; signature: string; originalHash: string; verifyCode: string; verifyUrl: string;
}

/** Original document + a footer on every page + a signature certificate page. */
export async function signedPdf(original: Uint8Array, s: SignInfo): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { ignoreEncryption: true }); doc.registerFontkit(fontkit);
  const f = fonts(); const font = await doc.embedFont(f.regular, { subset: true }); const bold = await doc.embedFont(f.bold, { subset: true });
  const total = doc.getPageCount();
  const foot = `Signed electronically by ${s.signerName} on ${s.signedAt} · Verification ${s.verifyCode} · see signature certificate`;
  doc.getPages().forEach((p: PDFPage) => {
    const { width } = p.getSize(); const size = 7;
    const w = font.widthOfTextAtSize(foot, size);
    p.drawText(foot, { x: Math.max(20, (width - w) / 2), y: 14, size, font, color: C.mute });
  });
  const page = doc.addPage(A4); let y = A4[1] - M;
  const text = (t: string, x: number, size: number, o: { b?: boolean; c?: typeof C.ink } = {}) => page.drawText(t, { x, y, size, font: o.b ? bold : font, color: o.c ?? C.ink });
  text(s.org.toUpperCase(), M, 9, { b: true, c: C.mute }); y -= 26;
  text("Signature certificate", M, 20, { b: true }); y -= 18;
  text(`For: ${s.title}`, M, 11, { c: C.soft }); y -= 14;
  page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 1.2, color: C.blue }); y -= 30;
  // signature box
  page.drawRectangle({ x: M, y: y - 96, width: A4[0] - 2 * M, height: 110, borderColor: C.line, borderWidth: 1, color: rgb(0.97, 0.98, 1) });
  try {
    const png = await doc.embedPng(Buffer.from(s.signature.split(",")[1] ?? "", "base64"));
    const h = 64, w = Math.min(260, (png.width / png.height) * h);
    page.drawImage(png, { x: M + 16, y: y - 80, width: w, height: h });
  } catch { /* signature image unreadable: the typed name below still stands */ }
  page.drawText(s.signerName, { x: M + 16, y: y - 92, size: 10, font: bold, color: C.ink });
  page.drawText("Signed electronically", { x: A4[0] - M - 16 - font.widthOfTextAtSize("Signed electronically", 9), y: y - 92, size: 9, font, color: C.mute });
  y -= 140;
  const rows: [string, string][] = [
    ["Signer", s.signerName + (s.signerEmail ? ` <${s.signerEmail}>` : "")],
    ["Sent by", `${s.sentBy} on ${s.sentAt}`],
    ["Opened", s.viewedAt ?? "—"],
    ["Signed", s.signedAt],
    ["IP address (shortened)", s.ip ?? "—"],
    ["Device", s.device],
    ["Pages signed", String(total)],
    ["Document fingerprint (SHA-256)", s.originalHash],
    ["Verification code", s.verifyCode],
  ];
  for (const [k, v] of rows) {
    page.drawText(k, { x: M, y, size: 9, font, color: C.mute });
    const lines = k.startsWith("Document") ? (v.match(/.{1,32}/g) ?? [v]) : wrap(v, bold, 9.5, A4[0] - 2 * M - 170);
    lines.forEach((l, i) => page.drawText(l, { x: M + 170, y: y - i * 13, size: 9.5, font: k.startsWith("Document") ? font : bold, color: C.ink }));
    y -= 13 * lines.length + 9;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: A4[0] - M, y: y + 4 }, thickness: 0.5, color: C.line });
    y -= 6;
  }
  y -= 10;
  const qr = await doc.embedPng(await QRCode.toBuffer(s.verifyUrl, { margin: 0, width: 240 }));
  page.drawImage(qr, { x: M, y: y - 84, width: 84, height: 84 });
  const note = [
    "The signer read this document, agreed to sign it electronically and drew their signature.",
    "Scan the QR code or open the link below to check this signature is genuine. The fingerprint",
    "above identifies the exact document that was signed; any change to it gives a different fingerprint.",
    s.verifyUrl,
  ];
  note.forEach((l, i) => page.drawText(l, { x: M + 100, y: y - 14 - i * 14, size: 8.5, font: i === 3 ? bold : font, color: i === 3 ? C.blue : C.soft }));
  page.drawText("Generated by Velkomo Signa", { x: M, y: 30, size: 7.5, font, color: C.mute });
  doc.setTitle(`${s.title} — signed by ${s.signerName}`);
  return doc.save();
}
