/** @type {import("next").NextConfig} */
const storage = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : "";
const captcha = "https://hcaptcha.com https://*.hcaptcha.com";
// Content-Security-Policy for pages. Next.js needs inline scripts; everything else is limited to this site,
// the file storage (direct uploads / signed downloads) and hCaptcha when it's used.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${captcha}`,
  `style-src 'self' 'unsafe-inline' ${captcha}`,
  `img-src 'self' data: blob: ${storage}`.trim(),
  "font-src 'self' data:",
  `connect-src 'self' ${storage} ${captcha}`.trim(),
  `frame-src ${captcha}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const config = {
  poweredByHeader: false,
  serverExternalPackages: ["postgres", "web-push", "nodemailer", "pdf-lib", "@pdf-lib/fontkit"],
  // the PDF routes read the embedded font from disk
  outputFileTracingIncludes: { "/api/pdf": ["./assets/fonts/**"], "/my-documents/[id]": ["./assets/fonts/**"], "/documents/**": ["./assets/fonts/**"] },
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    ];
    return [
      { source: "/(.*)", headers: common },
      // file downloads set their own, stricter policy
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
    ];
  },
};
export default config;
