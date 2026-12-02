# Customer editing and invitation recovery — 2 December 2026

## Problems addressed

The customer-profile conflict flow previously changed only its expected revision
after a review, then resent the entire original form. A newer unrelated company
field could therefore be restored to an old value. Tab navigation also discarded
unsaved company data, and a failed background dossier read unmounted the form.

Customer/user creation and optional invitation sending share one user flow but
are separate server operations. A failure during sending previously skipped the
cache refresh even when the customer or user had already been created.

## Resulting behavior

- Profile PATCH requests contain only intentional field changes. Clearing a
  field remains an explicit change.
- After a rejected revision, comparison uses the original snapshot, local edits
  and the current server values. Server-only changes are preserved. Each field
  changed differently on both sides requires an explicit local/server choice.
- The user reviews the merged form before submitting it against the current
  revision. Another concurrent update still causes the API's normal rejection.
- Unsaved profile edits and an in-progress save block tab/route navigation;
  refresh or closing the page uses the browser's unload confirmation. Canceling
  navigation retains the form. Saving disables fields to avoid losing new edits
  while the previous submission is in flight.
- Background read failures keep the existing dossier/form mounted and offer a
  retry. Reset uses the newest confirmed snapshot, including a successful save
  whose subsequent refresh failed. The dossier content is keyed by customer so
  profile, user actions, activation links and commercial dialogs cannot carry
  state across cached customers. Adding a user is scoped to the customer that
  opened the dialog.
- Confirmed customer/user creation remains visible after a separate send
  failure; relevant caches refresh and duplicate creation is no longer offered.
  Mailstatus is invalidated together with the dossier after customer actions.
- Invitation responses may optionally report `superseded` and `message`. This
  is backward compatible with the previous response. Superseded attempts show
  their current-state explanation instead of claiming current delivery.
- Dossier tab navigation retains the original filtered customer-list location.

## Verification

The candidate source passed the access contract, TypeScript checking, zero-warning
ESLint, all 223 unit/component tests in 31 files, and the production Pages build
with the existing bundle budget.

The new unit/component regressions cover field clearing, unrelated concurrent
changes, conflicting values, explicit choices, stale-revision retry, background
read failure, confirmed-save reset, tab/unload handling, switching to a cached
second customer, switching with an open user-action dialog, and partial
creation/invitation failure.

`approved-r01-customers.spec.ts` now also contains a two-authenticated-tab edit:
one tab changes both a shared field and an unrelated field; the other observes a
real HTTP 409, chooses its value for the shared field, saves, and reloads both
values. That test must be run through the existing isolated API/PostgreSQL suite
for the final combined API/frontend candidate. Unit responses are fixtures and
do not establish live deployment, real mail delivery or payment success.

No production customer data or external mail was changed by these local tests.
