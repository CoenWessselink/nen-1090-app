# Public interactive demo

The public `/demo/*` route is a local demonstration workspace for the approved
four-stage flow: project, basis, weld inspection, reporting. It uses shared visual
primitives and translations, but intentionally has no production API or session
provider. It demonstrates the workflow; it does not create a real tenant or an
official release.

## Entry and isolation

`src/main.tsx` chooses a lazy entry before importing the normal application:
`DemoEntry` for `/demo` and its descendants; `ProductionApp` for other paths.
`DemoEntry` imports its own data router and error boundary. It must not import
`AppProviders`, the auth store, API client, support session, billing, telemetry,
`WorkflowUI`, or `MobilePageScaffold`. Those modules have dependencies or startup
side effects that do not belong in a public demo. Normal app authorization remains
in the production entry. Exits to signup/pricing use ordinary links and preserve
the selected NL/DE/EN language.

The demonstration makes no API requests. A GET, mutation, account bootstrap,
server upload or production session cleanup from this entry is a regression.
Browser tests abort API requests and assert that none were attempted, and preserve
an existing-account sentinel to catch accidental auth-store imports.

## Scenarios and persistence

Three examples are selectable: a new empty project, an inspection in progress and
a deviation requiring repair. State is held under separate browser local-storage
keys `wip.public-demo.v1:project`, `:inspectie` and `:herstel`. Reset requires an
explicit confirmation and replaces only the selected example. State is schema
validated before use and before saving. There are no actual customer fixtures.
Application language uses the existing shared language preference.

Saving confirms storage before advancing. Quota/blocked storage errors keep the
form input and display a failure. Browser Back/Forward, in-app navigation and page
unload protect unsaved changes; language changes keep the current input. Demo
storage is local to this browser, not a cloud backup or cross-device workspace.

## Workflow rules

New projects start with blank execution class and template. A complete explicit
basis is required before registering/inspecting welds, including through direct
links. New weld assessments start blank. The demonstration template has three
illustrative checkpoints; it is not normative text or an acceptance standard.

Draft saving allows incomplete checks. Advancing requires every checkpoint, a
reason for the one permitted N/A choice, and a note plus evidence for a deviation.
The next action selects the next unfinished inspection. An original finding is
preserved when repair is recorded. Repair needs a description and evidence; it
starts a separate blank reinspection. Repeated repair rounds retain their prior
repair and reinspection results.

The demo opens the work list at the next unfinished inspection or reinspection.
If only findings remain, the deviations tab opens with the affected weld in view.
When all welds conform, the list shows every weld and offers reporting. Searching
or changing tabs limits the primary action to the visible results. Clearing a
selection restores all rows. A saved repair link stops offering another repair
when that weld is already under reinspection or conforms.

The signed-in weld list also picks a nonempty tab within the search and assembly
scope. An explicit tab or status from a link or saved preference always takes
precedence. This display choice leaves the project data and release rules intact.

Evidence is either an explicitly watermarked demo illustration or a locally read
JPG/PNG/WebP sample file (up to 1 MB per image; three per checkpoint). No file
leaves the browser. Navigating away during reading is guarded and unmounted
readers are aborted. Remote evidence URLs are rejected when restoring state.

## Reporting

The report lists unresolved items and requires each individual dossier
acknowledgement before a demo review. Demo release is a separate confirmation
bound to the current source revision. Source changes reset acknowledgements and
make an earlier review/release stale, while its history is retained. Identical
source saves keep the current revision. Editing an acknowledgement requires a new
review. All release labels explicitly state that they are demo/simulated.

The report can be printed or saved as PDF through the browser print dialog. Its
filename starts with `DEMO-` and contains project name, client and date. A print
watermark marks **every page** as DEMO; supporting browsers also show a page
margin footer. The report explicitly states that it has no official status. This was verified on
a five-page, 20-weld export. Original findings, repair and reinspection evidence
remain visible. This does not call the production PDF/export endpoints.

## Verification

- `npm run test:unit -- tests/unit/demo-workflow.test.ts` checks blank new records,
  explicit evidence/N/A, repair/reinspection, next selection, review/release,
  revision invalidation, no-op saves, scoped reset and storage rejection.
- `tests/e2e/public-demo.spec.ts` uses the real browser demo route on loopback,
  without API fixtures. It covers creation through reporting, local evidence,
  persistence, navigation protection, storage failure, source guards, language,
  mobile width down to 320 CSS pixels and zero API access.
- `tests/unit/weld-flow-model.test.ts` and the “weld list opens” test in
  `tests/e2e/mobile-navigation-layout.spec.ts` cover the signed-in work list.
  The latter runs against local API fixtures.
- Run a production build before the standard Playwright command, or run Vite and
  Playwright in the same process environment with
  `PLAYWRIGHT_REUSE_EXISTING_SERVER=1` when testing a dev server.

The marketing repository links its EN/NL/DE demo pages directly to this entry and
retains the separate guided enquiry form. Its language-route tests verify the
explicit locale and fixed app host/path.
