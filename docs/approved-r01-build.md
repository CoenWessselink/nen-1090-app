# WeldInspect Pro — approved R01 implementation

The approved reference is **WeldInspectPro_Visueel_Functioneel_Voorstel_R01.pdf**
(109 pages, 89 screen examples and 75 source surfaces/states). The implementation
uses the existing React application and FastAPI service; it does not replace the
product with a static mockup.

## Working areas

| Area | Active implementation |
| --- | --- |
| Shared shell, desktop and mobile | `src/app/layout/AppShell.tsx`, `src/components/layout`, `src/styles/approved-design.css` |
| Login, activation, password recovery/change, logout | `src/features/auth` |
| Work queue, projects, three-step project form | `src/features/mobile/MobileDashboardPage.tsx`, `MobileProjectsPage.tsx`, `MobileProjectCreatePage.tsx` |
| Project context, assemblies and activity | `MobileProject360Page.tsx`, `MobileAssemblyCreatePage.tsx`, `src/features/projecten/ProjectHistoryPage.tsx` |
| Weld create/edit, inspection, repair and reinspection | `src/features/welds` |
| Documents, upload recovery and PDF viewer | `MobileDocumentsPage.tsx`, `UploadQueuePanel.tsx`, `MobilePdfViewerPage.tsx` |
| CE evidence, review, release and report | `MobileCeDossierPage.tsx`, `src/features/ce-dossier` |
| Master data, templates, norms and organisation | `src/features/instellingen` |
| Customer overview, dossier, people, profile, support | `src/features/superadmin/customers`, `TenantProfilePage.tsx` |
| Subscriptions, limits, features and audit | `src/features/superadmin/commercial-governance` |
| Invoices and invoice PDF | `src/features/superadmin/invoices` |
| Customer subscription and payment confirmation | `src/features/billing` |
| Platform status and onboarding | `src/features/superadmin/control-center` |
| Search, notifications, unavailable/no-access states, help | `src/components/search`, `src/components/feedback`, `src/features/help` |

Existing route aliases are preserved in `src/app/router/routes.tsx`. Tabs and
dialogs are states of their parent working area; they do not require separate
duplicate routes or independent sources of customer data.

## Behaviour that must remain true

- An unassessed inspection remains unassessed. Missing data and API errors never
  become conforming results, approved documents or an empty successful response.
- An inspection is saved with its source template/version and server revision.
  A concurrent change produces a comparison; local input is retained.
- A repair is followed by a separate reinspection. Saving a repair does not
  automatically make the original result conforming.
- Each uploaded file has its own confirmed outcome. Retrying failed files does
  not create another project/weld or resend already confirmed files.
- CE review and release bind to the actual evidence revision/hash. A source
  change invalidates an earlier release; the old history remains available.
- Customer creation does not send mail by default. Invitations, activation,
  membership, document issuance, delivery and payment each have their own state.
- A tenant administrator is not a platform administrator. Support sessions are
  time-limited, audited and read-only; they preserve the operator's identity.
- Query state and active project state are isolated by account, tenant and support
  session. Switching scope discards the previous scope's in-memory query client.
- Organisation settings and the superadmin company profile use the same profile
  service. Existing disagreements are preserved for explicit review. Logo and
  additional WKA/administration fields are retained.
- Prices and payment state come from the API. Checkout requires a reviewed quote,
  its revision, both explicit consents and an idempotency key. A return from the
  payment provider is not itself proof of payment.
- GET requests do not create demonstration projects, users or master data.

## Verification

```sh
npm ci
npm run test:access
npm run test:unit
npm run typecheck
npm run lint:ci
npm run build:pages
npm run test:smoke
```

Public-route smoke tests use an explicit unauthenticated API fixture. They prove
public rendering and session rejection, not successful business transactions.
The functional suite uses an actual local HTTP API, HttpOnly cookies and a
disposable PostgreSQL database:

```sh
# From the sibling NEN10900-api checkout, with its virtual environment active:
python scripts/run_approved_browser_e2e.py --frontend ../nen-1090-app
```

This optional helper requires `pgserver` in that development environment and a
Playwright Chromium installation. It creates its own database, starts the API,
builds the production frontend and runs `playwright.approved.config.ts`. The
fixture refuses non-empty or non-test databases. Test accounts are isolated
`example.com` accounts, never production credentials. The optional
`--browser-module` argument supports the packaged Chromium runtime used in the
restricted development workspace.

For CI, API CI Production provides PostgreSQL 17 and checks out a pinned frontend
commit. Its environment explicitly supplies `PLAYWRIGHT_API_URL`,
`PLAYWRIGHT_BASE_URL` and `WELD_E2E_ALLOW_MUTATIONS=1`. The approved suite rejects
external API targets. It covers real inspection persistence/logout, project and
document/review journeys, customer creation/activation, support boundaries and
authenticated surface reads. Organisation/profile consistency, master-data
CRUD and locked-standard/tenant-copy template operations are exercised through
the UI. The project list also verifies mobile cards and retained filters.
Provider/mail transports are stubbed only in the
isolated backend integration tests; no real customer mail or payment is required
to exercise failure, retry and confirmation behaviour.

The mobile layout regression also checks the actual saved-inspection buttons
above the navigation at 320, 390, 950 and 1023 pixels, including multiple scroll
positions and navigation height changes without a window resize. It checks
pointer hit-testing, last-content reachability and unchanged stored revisions.
At 320 and 390 pixels the work queue uses task cards, with complete project,
status and action text and no horizontal scrolling required; desktop retains
its table. The regression checks field bounds and every visible task link.
The additional inset is a Chromium layout simulation, not a physical iPhone test.

`mobile-navigation-layout.spec.ts` uses explicit loopback-only response fixtures
to check closed/open drawer focus, the 1023/1024px breakpoint and complete long
document headings with reachable actions at 320/390px. These layout checks are
part of App Checks; they do not establish authentication or persistence. Unit
checks keep the customer bottom tab active throughout customer dossier routes.

Historical tests that only asserted a visible page body or used localStorage
tokens are not evidence of authenticated functionality. The CE/customer workflow
checks now target actual state transitions and the cross-repository HTTP suite.

## Release and operational boundaries

Publish the compatible API schema/application before making the frontend release
available to users. The API requires the existing tenant-profile migration and
the commercial, quality and customer-operation migrations through `0053`.
Review the existing production migration state and use the deployment's approved
database migration procedure; the E2E fixture is never a production bootstrap.

The API readiness check reads the required schema and rejects incomplete
installations. It performs no DDL. Scheduled subscription changes run from the API
lifespan worker in production/prod/staging, with durable database records, row
locks and audit. Provider uncertainty remains visible for review. The service
must be running for scheduled work to execute; this is not an independent Azure
scheduled-job deployment.

Deployment verification checks the immutable source revision, not merely an HTTP
200 response: the app exposes `release.json`, and the container sets
`APP_REVISION` for API readiness. The frontend reuses the CI-validated release artefact for deployment. The API
deployment builds its container image from the immutable source commit that
passed API CI; it does not reuse a container image produced by that CI run.

Local Chromium desktop/mobile-viewport verification is not a claim that physical
iOS/Safari devices, production mail delivery or real payment-provider credentials
were exercised. Those require checks in their actual configured environment.
