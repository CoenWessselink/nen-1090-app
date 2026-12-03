# Customer management — CWS Planning reference

## Purpose and source

The user approved the CWS Planning management page on 3 December 2026 and
requested the same management structure in WeldInspectPro. The reference is
CWS Planning `3356451` (`portal/index.html`, `css/portal.css`) and the supplied
payment-settings screenshot. Its full-width navy header, white side navigation,
Open Sans typography, light canvas, bordered cards and aligned forms are applied
to the existing WeldInspectPro business functions.

## Routes

| Route | Content |
| --- | --- |
| `/beheer` | Own-company overview with current company, account and subscription data |
| `/beheer?tab=bedrijfsgegevens` | Existing canonical company form, logo and conflict handling |
| `/beheer?tab=gebruikers` | Own-company accounts, roles, statuses and filters |
| `/beheer?tab=support` | Existing help and support content |
| `/billing` | Existing subscription purchase and customer invoices |
| `/superadmin` | Existing platform overview |
| `/superadmin/klanten` | Existing customer search and creation |
| `/superadmin/tenant/:tenantId/profile` | Existing customer dossier and all its actions |
| `/superadmin/invoices` | Existing invoice/payment management |
| `/superadmin/betaalinstellingen` | Actual seller, public tariffs and Mollie configuration |
| `/superadmin/control-center` | Existing system status and onboarding |

Management is reachable through **Bedrijfsbeheer** in the working environment.
The header always exposes **Naar app** and the existing **Uitloggen** route.
At widths up to 760px the navigation becomes a horizontally scrollable rail;
forms become one column. Desktop uses the approved 244px/205px sidebar widths.

## Boundaries

- Platform pages retain the platform role guard and server authorization.
- Company users cannot access platform seller or payment settings.
- Support sessions cannot fetch or display cached payment/company administration.
- Company data is keyed by company and actor; mismatched company responses are
  rejected. Missing company context shows a recovery action instead of loading
  indefinitely.
- Existing company editing, concurrent-change comparison, invoice operations and
  customer dossier functionality are reused. The inspection workspace stays on
  its existing layout.
- The company member list uses the existing tenant-scoped `/team/users` endpoint.
  User invitations and role changes remain in the existing platform customer
  dossier. The legacy tenant invitation endpoint was not exposed as a new UI
  action because its authorization needs separate remediation.
- Global payment settings are read-only and use
  `/api/v1/superadmin/billing/settings`. Changes to server configuration remain
  separate from existing customer contract edits. No credentials enter the UI.
- Public tariff values include VAT; net amount and VAT are shown explicitly.
  Existing customer contract defaults are separately labelled as net values.
- Configuration is not proof of a settled payment, provider-enabled payment
  method, mandate or successful recurring collection. Missing terms revision
  remains explicitly unrecorded.

## Verification

The existing unit/contract suite, targeted management authorization/cache tests,
TypeScript/lint/build checks and production-bundle browser smoke checks cover the
change. `management-layout.spec.ts` uses explicit display fixtures to inspect
1440px, 1080px and 390px layouts, navigation, own-company forms and denied
platform routes. These fixtures are not evidence of live login or payment.
Production deployment and live provider verification must be reported separately
against their exact deployed revisions.

The self-hosted Open Sans files retain their accompanying license.
