# R02 — Google/passkey entry and native Weld sessions

## Release status (13 December 2026)

The app implements the external sign-in entry and callback. It asks the native
API which methods are configured and shows only those methods. Email/password
and email codes remain available. Neither a public deployment nor this source
activates a Google provider or enrolls a passkey.

Production provider activation remains blocked on the correct Cloudflare Access
application and management context. The existing Planning Access page visibly
offers Google/passkey routes, but its deployment credential returns empty
account application/provider lists and 403 for zone-scoped Access administration.
The current Weld host does not yet have a verified protected callback, issuer
and Weld application audience. An unrelated Planning audience is not substituted.

## Behavior

1. `GET /api/v1/auth/access/methods` returns enabled native API configuration.
   Missing/failed metadata keeps the existing native methods usable.
2. A click starts a same-origin POST. The API sets a short-lived HttpOnly browser
   flow cookie and returns a random state and fixed callback path.
3. Full navigation to `/auth/access/google` or `/auth/access/passkeys` passes
   through the configured Access application. Google/passkey verification and
   passkey enrollment belong to that provider.
4. The callback posts only the method, state and optional organization. It never
   reads an Access token into JavaScript or puts one in a URL or browser storage.
5. The native API verifies the signed identity and the current native account
   and membership. Multiple memberships produce an organization choice that is
   checked again when submitted. The native session uses the normal HttpOnly
   cookies and preserves language and a validated destination.

Both Pages proxies preserve the flow/native cookies. The compatibility proxy
does not inject an old bearer session, refresh or replay a federation exchange.
Its successful response also refreshes the compatibility cookie names.

## Verification

- TypeScript, zero-warning ESLint, all NL/EN/DE catalog entries and the actual
  Pages build with its bundle-size gate pass.
- The complete unit suite passed 564 tests before the additional four
  compatibility-proxy cases. The final targeted suite passes 13 tests covering
  the callback, metadata, continuation safety and both proxies, including the
  existing email-code proxy cases.
- `tests/access-native-browser.mjs` exercised the compiled app against real
  native API routes and isolated PostgreSQL at 1440px and 390px. Each size
  completed Google entry, passkey entry, password and email-code login,
  organization selection, current-role validation, HttpOnly cookie checks,
  reload and logout. Eight login audit entries were stored; no account or
  membership was created. There were no browser page errors or horizontal
  overflow on the organization choice.
- For that browser gate, only the external identity boundary is a synthetic
  RSA-signed fixture; the native API and database are real. Email is captured in
  a synthetic outbox. This proves integration, **not** a live Google OAuth login,
  real mail delivery, passkey enrollment or authenticator completion.

The paired API contains `tests/access_browser_fixture.py`, which refuses to run
without an explicit test flag, a loopback test database and the actual app build.
The browser runner similarly refuses non-loopback targets. It closes the fixture
after testing. Use `WELD_PLAYWRIGHT_PACKAGE` only to locate an installed local
Playwright package and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` when necessary.

## Deployment

Base source: `c3736dfb22b61b948f445cf38d404e73164d4a8a` on current `main`.
The existing Cloudflare workflow validates the exact app commit before uploading
its immutable release and checks the production `release.json` afterwards.
No provider flag is embedded in the bundle. Until the paired API has verified
configuration, Google/passkey remain unadvertised; native login is unchanged.
