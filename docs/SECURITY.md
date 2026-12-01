# Security review — December 2026

Scope: the whole app (hotel/organisation app, Platform, public pages, APIs), its dependencies and its data-privacy features.
Method: dependency audit, code review of every server action / API route / public page (plus an independent second review of
authorization), and black-box attacks against a running build (`tests/e2e/attack.cjs`, 30 checks).

## Fixed in this review

| # | Issue | Severity | Fix |
|---|---|---|---|
| 1 | An organisation admin could grant access rows pointing at another organisation's forms/groups (FKs don't check the tenant), then read that organisation's submissions | **High** | DB triggers reject any `form_access`, `group_members`, `approval_step_approvers` row whose form/group/user is in another organisation; `signa_form_access()` only counts rows of the session's organisation; mismatched rows cleaned (migration 0022) |
| 2 | A private file could be read by typing its id into your own answer and using your status / approval link | Medium | Access requires the id to be in one of the form's **file fields**, same organisation; approval-link access ends once the link is used |
| 3 | E-mail approval links kept working for deactivated approvers or after Approval access was removed | Medium | Link checks the approver is active and still has Approval access (delegates excepted) |
| 4 | A used / expired / out-of-date e-mail approval link still showed the request's answers | Medium | Such links now show only a notice |
| 5 | Erasing a person could delete their requests in other organisations of the group | Medium | Limited to the admin's organisation |
| 6 | Rate limits could be bypassed by faking `X-Forwarded-For` | Medium | Client IP taken from the host's trusted header or the last proxy hop (`TRUSTED_IP_HEADER` optional) |
| 7 | "Forgot password" revealed whether a username exists | Medium | Always the same answer |
| 8 | CSV/Excel exports kept answers like `=HYPERLINK(…)` as live formulas | Medium | Text starting with `= + - @` is exported as plain text (submissions export and billing CSV) |
| 9 | Missing Content-Security-Policy and HSTS; framework header shown | Medium | CSP, HSTS, Permissions-Policy, COOP added; `X-Powered-By` removed |
| 10 | Admin actions could sign out users of other organisations (sessions deleted even when the RLS update matched nothing) | Low | Sessions only cleared when the change applied |
| 11 | Signed contracts filed under the hotel a cluster user had switched to | Low | Stored under the sending organisation |
| 12 | Privacy-request answers / bulk-approve errors / form owner change could touch other organisations' ids | Low | Scoped to the admin's organisation |
| 13 | Public requester could still resubmit after the organisation's subscription ended; no rate limit | Low | Blocked + rate-limited |
| 14 | Erasing a person left their name in the audit history and their address in the e-mail log | Privacy | Replaced with "Former user …" / erased |
| 15 | Internal helper exported from a server-action file | Low | Moved to `lib/approvers.ts` |
| 16 | PostCSS (inside Next.js) had published advisories | Build-time | Forced to patched 8.5.34; `npm audit`: 0 vulnerabilities |

## Verified safe (attacks that failed)
Stored XSS in answers/titles · cross-organisation access to requests, PDFs, ZIPs, attachments, exports · anonymous access to APIs and Platform ·
hotel ↔ Platform session separation · session replay after sign-out · open redirects (`//`, `/\`) · HTML/SVG/disguised uploads ·
account lockout · verification pages never show answers · e-mail approval links single-use · Platform/billing endpoints require a Super Admin.

## Still to do outside the code
- Put the app behind HTTPS only (Render does this) and set `TRUSTED_IP_HEADER` if your host documents one.
- Change the Super Admin password from the demo value and turn on two-factor.
- Keep `npm audit` in your release checklist; re-run `node tests/e2e/attack.cjs` against staging before releases.
- Known trade-off: anyone can lock an account for 15 minutes with 5 wrong passwords (protects against guessing).
