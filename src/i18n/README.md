# Interface languages

WeldInspectPro uses an explicit source catalog for Dutch, German and English. `t(source, values)` translates application copy. It never translates a DOM subtree or an object returned by the API. Names, project descriptions, comments, uploaded documents, identifiers and other customer content retain their original values.

## Preference and routes

`language.ts` resolves a valid `lang=nl|de|en` query first, then a locale path, the `wip_language` cookie, local storage and Dutch. The cookie is shared by the marketing site and app on `weldinspectpro.com`. Changing language updates the current route without remounting its form, so input, selections and consent remain intact. React subscriptions also update existing labels and system notifications. Formatters use the chosen locale; raw dates, request values and document identifiers remain stable.

Keep checkout intent in a validated `next` URL through login, activation and password recovery. Recovery tokens must not be copied to the subsequent login URL. The app allows internal application routes and HTTPS checkout paths on the owned marketing hosts. Payment redirects must still be HTTPS Mollie URLs. A language change cannot grant access, alter an accepted quote or satisfy a consent checkbox.

An uncertain checkout attempt keeps its complete original request body, including `language` and `request_key`, until the user resets the selection. Its safe retry must not acquire a different language under the same idempotency key.

## Source conventions

- Use static `t('Application copy')` calls and named interpolation fields such as `t('Project {value0}', { value0: project.name })`.
- Call `useLanguage()` in components that render translated copy, including components whose labels come from a helper.
- Module-level metadata uses getters for display labels. Source-owned tuple collections translate their labels at the render site; stored option values are not translated.
- Keep internal status codes independent of the displayed status text. Style and permission decisions use the code or explicit evidence flags.
- `translateSystemMessage` is limited to application errors, validation and notifications that were created before a language switch. It preserves interpolation values. Do not pass names, descriptions, template content or other customer values to it.
- Native form constraints have localized messages. API requests send `Accept-Language`; checkout and account email requests also carry the explicit `language` field.
- The approved legal document links keep their original contract language. Checkout explains that selecting an interface language does not translate the binding conditions.
- The existing product video has Dutch on-screen text. Its English and German subtitle tracks follow the preference, with an explicit notice about the original screen language.

Run `npm run test:i18n` to verify every static source binding, complete translations and interpolation integrity. Run `npm run test:i18n -- --write-inventory` after changing source bindings to regenerate `source-catalog.json`. The catalog also contains source-owned label collections and known server messages, so catalog size is larger than the number of static calls.

## Verification

The production browser fixture `tests/e2e/language-continuity.spec.ts` verifies native validation, live switching, retained form data and consent, account recovery/activation continuations, payment retry identity, shared preference on reload, responsive layouts and subtitle language. It uses simulated API responses on loopback. `auth-checkout-return.spec.ts` separately covers guarded payment returns and the marketing checkout hostname. Real PostgreSQL onboarding, single-use tokens, sessions, checkout receipts, payment reconciliation and lead replay are covered by the API test suite; external delivery and provider payment settlement are not claimed by these UI tests.
