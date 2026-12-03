# WeldInspectPro R02 — project flow and public demo

This change implements the approved `WeldInspectPro_Flowvoorstel_R02_20261203.pdf`
on top of the existing R01 application. It preserves the inspection, repair,
dossier, customer-scope and billing contracts in `approved-r01-build.md`.

## Project workflow

The permanent navigation is Project → Uitgangspunten → Lassen controleren →
Rapportage. Documents, assemblies and history remain available as secondary
project actions. Existing projects open with the next action based on current
saved evidence; they do not have to repeat project setup.

Project creation has two input stages. Stage one holds project number, name and
client locally. Stage two collects the execution class and explicit norm/template
selection. No project is labelled saved before the server confirms creation.
Partial success keeps the created identity and original idempotency key, so retrying
a failed norm selection does not create another project. Successful save opens the
weld work list directly. Existing settings remain editable through
`/projecten/:id/bewerken?step=uitgangspunten`.

The work list contains four views: to inspect, deviations, reinspection and all
welds. It filters the complete canonical server collection, then paginates it.
Search, assembly and page are carried into inspection and back again using a
bounded list query. Arbitrary return URLs are never accepted. An explicit missing
`inspection_status` stays uninspected even if an old weld status says conforming.

Weld creation shows identity and location first. Inherited project settings remain
visible in a compact summary and editable in an expandable group. Saving another
weld creates a fresh form only after the previous identity and uploads have been
confirmed. Ordinary save and edit/recovery remain available.

At a checkpoint, selecting a photo immediately uploads it and selects the returned
attachment IDs for that checkpoint. The checkpoint identity is captured at selection
time, including retries. Already confirmed uploads are not sent twice. A response
without an attachment identity is not silently treated as linked and is not
re-uploaded automatically. The inspection must still be saved to persist its
attachment links. Uploads, pending files and revision conflicts block advancing or
starting repair work.

Draft inspection saves remain available. Save and next weld requires the required
checkpoints and evidence, waits for the server save, refreshes the full list and
chooses the next item within the selected work list. Other open work returns to the
appropriate list. Reportage is opened only once the complete current list has no
unassessed or failed welds. This navigation does not approve or release a report.

## Reportage

One project page shows open points, each required dossier acknowledgment, the
report summary, source links, review and a separate explicit release action. The
full report remains available for review. The page itself does not generate a PDF;
PDF retrieval is explicit and retains the existing server caching and filename
`projectnaam-opdrachtgever-datum.pdf`.

The aggregate, review and release must match the same project and source revision.
PDF download checks the source/review/release identity before and after retrieval.
Changed sources invalidate the current release while retaining historical records.
Read-only support sessions do not expose source mutation, download or release
controls. Global reports navigation is called Rapportarchief.

## Public demo

`/demo/` opens a separate public React entry. `main.tsx` imports either the demo or
ProductionApp based on a bounded pathname. The demo dependency graph does not load
production session providers, API transport, the auth store or telemetry. A demo
visit does not bootstrap a customer session or clear customer session state. The
ordinary application still validates its real HttpOnly session and permissions.
Both entry chunks have explicit recovery UI if their download fails.

The demo offers editable fictitious scenarios, the same four workflow stages,
criterion evidence, repair followed by a separate reinspection, and a labelled
simulation of review/release. Data is schema-validated and stored per scenario in
this browser. Reset requires confirmation and only resets the selected scenario.
Storage failure stays visible; the interface does not claim that an unsuccessful
write was saved. Demo reports are marked DEMO and do not establish an actual
inspection or formal release. They use browser printing, including Save as PDF.
No email, invitation, subscription or production project is created by the demo.

The public website retains its demo contact form and adds direct entry to the
interactive demo. Language preference is carried into it. Login also offers the
direct demo link. NL, DE and EN translations are source-bound; customer-entered
names, comments and evidence are never machine-translated at runtime.

## Verification

Run the ordinary release gates and demo browser contract:

```sh
npm run test:access
npm run test:i18n
npm run test:unit
npm run typecheck
npm run lint:ci
npm run build:pages
npm run test:smoke
```

The real API suite adds `approved-r01-flow.spec.ts` to cover two-stage project
creation, consecutive weld entry, direct attachment selection and confirmed
next-weld navigation with PostgreSQL persistence. Existing tests continue to cover
individual dossier acknowledgments, actual release/source invalidation, repair and
reinspection, scoped customer access and mobile control geometry. From the API repo:

```sh
python scripts/run_approved_browser_e2e.py --frontend ../nen-1090-app
```

The helper creates an empty disposable loopback database and never targets live
customer data. Local browser dimensions test responsive behavior; they do not
claim physical iOS/Safari verification, email delivery or payment settlement.
