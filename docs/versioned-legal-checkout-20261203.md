# Versioned WeldInspectPro customer agreements

New checkout uses the legal release supplied with its exact server quote. The
customer can read and save the fixed documents before separately confirming
the terms and DPA, a business order by an authorized representative, and the
recurring payment. No checkbox starts selected. Changing the quote resets all
choices; a stale legal response requires a new review. A transient failure
keeps the original request key to avoid creating an unintended second order.

`src/api/legal.ts` validates trusted immutable document URLs, version and
digests. Purchase stays unavailable until both legal validation and configured
checkout are present. Payment acceptance must refer to the same payment ID,
version and document digest. Historical receipts without acceptance evidence
are never displayed as newly accepted.

The customer billing overview and return page show recorded acceptance and
the server's confirmation status. A protected download retrieves the JSON
order evidence without putting credentials in a link. Mail-service acceptance
is described separately from inbox delivery. Recurring setup waits for the
server's notice-period checks; the app does not infer a successful payment or
mandate from a return URL.

Platform payment settings include the legal documents, confirmation readiness
and a guarded notice panel. An explicit retry shows the frozen company,
recipient, order and scheduled charge, requires a reason, prevents concurrent
submissions and refreshes the server decision after uncertain outcomes. The
panel is unavailable during impersonation/support or without platform rights.
Only a deliberate operator action may call the production retry route.

Optional analysis requires the shared versioned `wip_privacy_choice` opt-in.
No visitor identifier or analysis request is created without that choice.
Rejecting or withdrawing removes accessible legacy analysis identifiers while
leaving authentication and the preference itself intact. Links to the terms,
privacy notice and cookie preferences are available in both application shells.

## Release and verification

Publish the marketing legal archive first, then the backend with the identical
pinned manifest and the app. Select the reviewed backend legal release only
after the published files have been checked. Provider configuration and live
payment evidence remain distinct. No real payment, charge, customer email,
outbox retry or historical consent backfill is part of the browser fixtures.

The unit suite covers version/price binding, missing consent, stale terms,
immutable request-key reuse, mismatched acceptance, optional analysis, notice
permissions and uncertain retries. Production-build browser checks cover the
existing management layout, checkout on desktop and narrow phones, consent
reset, unauthenticated routes and the existing post-login return behavior.
These are simulated local API responses; they do not prove bank settlement or
mailbox delivery. Production read-only checks are reported separately.
