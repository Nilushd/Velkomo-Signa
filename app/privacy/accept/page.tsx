import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { privacyOf } from "@/lib/privacy";
import { PublicShell } from "@/components/public-shell";
import { PrivacyNotice } from "@/components/privacy-notice";
import { acceptPrivacy } from "@/app/actions/privacy";
import { logoutAction } from "@/app/actions/auth";

export const metadata = { title: "Privacy notice" };

/** Asked once per person, at first sign-in — not on every form. */
export default async function AcceptPrivacy({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const u = await requireUser({ allowNoPrivacy: true });
  const { next } = await searchParams;
  const to = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (u.privacy_accepted) redirect(to);
  const p = await privacyOf(u.property_id);
  if (!p) redirect(to);
  return (
    <PublicShell>
      <p className="mx-auto mb-4 max-w-2xl text-center text-sm text-ink-soft">Welcome, {u.name.split(" ")[0]}. Before you start, please read how {u.property_name} handles the information you give in its forms. You&apos;ll only be asked once.</p>
      <PrivacyNotice p={p} tz={u.time_zone} />
      <div className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-end gap-3">
        <form action={logoutAction}><button className="btn-ghost">Not now — sign out</button></form>
        <form action={acceptPrivacy.bind(null, to)}><button className="btn-primary">I agree — continue</button></form>
      </div>
    </PublicShell>
  );
}
