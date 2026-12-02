# Project overview performance — 2 December 2026

## Change and compatibility

The overview previously requested the project list and then two detail resources
for every visible project: all welds for its inspection count, and the canonical
dossier review for its badge. Twenty projects therefore required 41 project HTTP
requests. Loading detailed weld records merely to count them was the principal
browser request bottleneck.

The overview now opts into `GET /projects?include_summary=true`. Each returned
project may contain:

```json
{
  "summary": {
    "inspections": { "total": 250, "assessed": 210, "rejected": 12 },
    "dossier": {
      "status": "released",
      "review_is_current": true,
      "blockers_count": 0,
      "revision": "canonical-source-revision"
    }
  }
}
```

The API owns these counts and the canonical dossier decision. The browser does
not infer release from a project status or from inspection counts. It validates
the optional summary before using it. Missing or invalid summaries retain the
existing weld and review requests for the affected row. Approved or released
summaries require `review_is_current: true`, matching the canonical API contract.
All existing detail screens and the R01 visual design remain in place.

Deploy the additive API change first, verify its old-client compatibility, then
deploy this app. If the app arrives first against the current old API, the extra
query parameter is ignored and the row detail fallback remains functional. The
performance gain requires an API that supplies valid summaries.

## Additional work

- Project and customer search still update the input and URL immediately, but
  wait 250 ms after the last edit before requesting results. React Query passes
  cancellation to fetch when an obsolete list request is no longer observed.
- The application shell subscribes only to sidebar state. Typing in global
  search or adding a notification no longer rerenders the entire shell/sidebar.
- Project overview summaries have a 30-second stale time, matching the previous
  per-row inspection/review freshness. Relevant project evidence, weld,
  assembly, review and release mutations invalidate the overview cache.
- Workspace-owned QueryClients, session refresh, tenant isolation, report/PDF
  loading and download filename behavior are unchanged. No global user-data
  cache or persistent browser data cache was introduced.

## Controlled browser comparison

This comparison measures a **synthetic loopback HTTP fixture**, not production,
Azure, database performance, or authentication/persistence correctness. It uses
the actual production frontend builds in Chromium 158.0.8127.0, twenty projects,
one hundred weld records per project and an artificial 125 ms delay for every
API response over HTTP/1.1. The fixture accepts GET only and the browser blocks
all external origins. It returns explicit synthetic authentication data.

The baseline is Git commit
`a8194d17efc8aa0e666280c244ef7ad31c96b3f3` (tree
`f9d913c5d13348b293e16c2806351fa53f97883f`). Five runs per build were interleaved
in the order AB, BA, AB, BA, AB. Each run used a new browser context. Readiness is
the time from navigation until all twenty inspection counts and dossier badges
are complete. Byte counts are serialized JSON response body bytes, excluding
headers and transport compression.

| Metric | Baseline | Candidate |
| --- | ---: | ---: |
| Project GET requests | 41 | 1 |
| All API GET requests, including session read | 42 | 2 |
| Project records returned | 20 | 20, including summaries |
| Detailed weld records returned | 2,000 | 0 |
| Separate dossier detail responses | 20 | 0 |
| API JSON response bytes | 615,396 | 8,176 |
| Ready time, median | 1,329.26 ms | 406.82 ms |
| Ready time, min–max | 1,325.11–1,523.33 ms | 387.56–486.11 ms |
| GET requests while typing `staalbouw` at 30 ms per character | 9 | 1 |

The deterministic request reduction is 97.56% for project requests and 98.67%
for the fixture's JSON bytes. Median readiness improved 69.40% in this controlled
HTTP/1.1 scenario. Those percentages must not be presented as a measured
production improvement: real network protocol, API cost, project size and
latency will affect the result.

All twenty displayed rows were text-identical in all five pairs. Desktop
1440×1000 full-page screenshots were pixel-identical for the first pair. Mobile
390×844 showed the same cards and no horizontal overflow; the first pair
differed by thirty pixels in the search focus border. There are no CSS/layout
changes in this patch.

The candidate was also measured against both a legacy API fixture without a
summary and one returning a malformed summary. Both retained identical row
text and correctly used 41 project requests. Search still used one settled
request in both fallback cases.

## Bundle tradeoff

| Main JavaScript entry | Baseline | Candidate |
| --- | ---: | ---: |
| Raw bytes | 447,986 | 449,175 |
| Gzip bytes, level 6 | 137,155 | 137,587 |

The main entry increases by 1,189 raw / 432 gzip bytes to validate summaries,
retain compatibility and debounce requests. This change targets HTTP fan-out
and redundant rendering; it does not claim a smaller JavaScript bundle.

The exact measured entry artifacts are:

- Baseline: `/assets/index-B-L1XyUl.js`, SHA-256
  `c8d496cd6ab9de453be7c29eba507c833b844841d3f0bbaa828595b27a1428c6`.
- Candidate: `/assets/index-D68F0Pvl.js`, SHA-256
  `6803d3f4598d883c601e74e0c3cde53648b4b06ac7d3ad8623762fba1bfc19ca`.

## Verification and reproduction

`npm run release:verify` passes: platform access checks, 215 tests across 29
unit-test files, TypeScript, lint with no warnings, the production/Pages build,
bundle budget, and five public browser smoke tests. Targeted coverage includes
summary validation, obsolete request cancellation, twenty-row request counts,
old API compatibility, search URL/filter preservation, cache invalidation and
shell subscription behavior. Three provider tests use the exact overview key
while independently changing user, tenant and support-session identity. They
verify a new QueryClient, cancellation and clearing of the old cache, and that
even an old transport response which ignores cancellation cannot populate the
new workspace. `AppProviders.tsx` owns this existing cache boundary;
`workspace.ts` derives its identity from user email, tenant and support session.

The eleven existing approved browser tests also pass against the actual API
candidate, a new disposable PostgreSQL database and real cookie login. They
cover customer onboarding without sending email, support identity and read-only
scope, login/logout, inspection persistence, mobile controls, the complete
project/weld/document/review/release flow, repair evidence, settings and tenant
and platform pages.

The optional `approved-r01-performance.spec.ts` additionally passes against the
API's persisted twenty-project fixture: 25 welds × 4 checks per project. Before
measuring the browser it independently reads each project's canonical welds and
review, proving that all twenty counts, dossier states and source revisions
match. The browser then requests only one project list response (21,092 JSON
bytes, plus 210 bytes for the session read), shows 13/25 assessed and 6 rejected
per project, and shows the same data on mobile without horizontal overflow.
One readiness observation was 496.91 ms with no artificial response delay. This
is integration evidence on synthetic persisted data, not a production or
statistically repeated timing comparison.

Run the real suite from the API checkout with its documented dependencies:

```sh
python scripts/run_approved_browser_e2e.py --frontend ../nen-1090-app --output artifacts/browser-approved
python scripts/run_approved_browser_e2e.py --frontend ../nen-1090-app --output artifacts/browser-overview --overview-fixture tests/e2e/approved-r01-performance.spec.ts
```

The second command requires the API's additive fixture/helper change. It
creates its own fresh database and sets `WELD_E2E_OVERVIEW_FIXTURE=1`; the extra
spec is explicitly skipped in ordinary runs without that fixture. Neither run
uses deployed accounts or services. The helper builds with a temporary local
API URL; rebuild with normal release settings afterward.

Build the baseline and candidate from their pinned sources into separate dist
directories. Run this command against each directory, alternating the order
for five runs per build:

```sh
node scripts/benchmark-project-overview.mjs /absolute/path/to/dist /absolute/path/to/result.json 1
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if the environment requires an existing
Chromium binary. The JSON report records every request, rendered row text, build
entry SHA-256, browser version and measurement conditions; it writes desktop
and mobile screenshots alongside the report. To verify compatibility:

```sh
BENCHMARK_API_MODE=legacy node scripts/benchmark-project-overview.mjs /absolute/path/to/candidate-dist /absolute/path/to/legacy.json 1
BENCHMARK_API_MODE=malformed node scripts/benchmark-project-overview.mjs /absolute/path/to/candidate-dist /absolute/path/to/malformed.json 1
```

Release verification must additionally use the final frontend and API source
pins in the approved disposable API/PostgreSQL workflow and confirm the live
deployment afterward. Keep the synthetic results separate from those results.
