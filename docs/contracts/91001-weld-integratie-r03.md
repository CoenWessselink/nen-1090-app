# WeldInspectPro · projectuitnodigingen en inlogcodes

De gezamenlijke app bevat de projectkiezer van 91002 en de presentatie en inlogcode van 91003. Gebruik de API met Alembic-versies 0057 en 0058. Stel voor een build met inlogcode `VITE_WELD_LOGIN_CODE=true` in. Houd deze optie uit voor een omgeving zonder code-API of mailconfiguratie.

## Gebruikersroute

Een bedrijfsbeheerder kiest in het projectoverzicht wie toegang nodig heeft.

- **Collega uitnodigen** verstuurt een projectlink aan een actief lid van hetzelfde bedrijf. De ontvanger meldt zich aan met het eigen account. De bestaande rechten blijven gelijk.
- **Projectkaart extern delen** geeft een externe ontvanger tijdelijk inzage in de projectkaart. Een externe uitnodiging is zeven dagen geldig en vereist een bestaand actief gastaccount met een eigen organisatie. De ontvanger vindt de uitnodiging op de projectenlijst of via de link in de mail. Na aanmelden kiest de ontvanger bij meerdere bedrijven de gewenste organisatie en bevestigt de keuze op de uitnodiging.

De kaart toont de status, uitvoeringsklasse, aanvaardingsklasse en aantallen lassen en inspecties. Documenten en het volledige project blijven afgeschermd. De bronbeheerder kan de uitnodiging intrekken. De API controleert elke aanvraag opnieuw. Een geopende kaart wordt iedere vijftien seconden opnieuw opgehaald.

## Lokale controle

Voer `npm ci`, `npm run typecheck`, `npm run lint:ci`, `npm run test:access`, `npm run test:i18n` en `npm run test:unit` uit. Herhaal de reguliere browserproeven volgens [de bouwinstructie](../approved-r01-build.md). Laat de afzonderlijke overzichtsproef draaien met de eigen database uit de API-workflow.

De extra proef vereist een eigen lege PostgreSQL-database op loopback met naam `weld_e2e_login`, een schone app- en API-checkout en een lege tijdelijke map buiten beide projecten. Voorbeeld voor twee lokale terminals, met de API-afhankelijkheden in de actieve Python-omgeving.

```sh
# API-terminal
export ENV=ci WELD_E2E_ALLOW_MUTATIONS=1
export DATABASE_URL=postgresql+psycopg://weld_test@127.0.0.1:5432/weld_e2e_login
export WELD_E2E_TEST_DATABASE_URL="$DATABASE_URL"
export APP_URL=http://127.0.0.1:58743 CORS_ORIGINS=http://127.0.0.1:58743
export AUTH_COOKIE_SECURE=false AUTH_COOKIE_SAMESITE=lax
export SKIP_COMPANY_SETTINGS_SCHEMA_RECONCILE=1 STORAGE_BACKEND=local
export UPLOAD_STORAGE_ROOT="$(mktemp -d)"
export WELD_E2E_MAIL_DIR="$(mktemp -d)"
echo "$WELD_E2E_MAIL_DIR"
python -m scripts.seed_quality_e2e
PYTHONPATH="$PWD:/absolute/path/to/nen-1090-app/tests/fixtures" python -B -m uvicorn weld_local_mail:app --host 127.0.0.1 --port 58733

# App-terminal
export WELD_E2E_MAIL_DIR=/absolute/path/printed/by/api-terminal
export WELD_E2E_ALLOW_MUTATIONS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:58743
export PLAYWRIGHT_API_URL=http://127.0.0.1:58733/api/v1 VITE_WELD_LOGIN_CODE=true
export VITE_API_BASE_URL="$PLAYWRIGHT_API_URL"
npm run build
node tests/weld-access-91001.mjs
```

De testomgeving vervangt het mailtransport van de lokale API en controleert dat de interne uitnodiging, de gastkaart en de intrekking terugkeren op de lokale webserver. De browserproef gebruikt voor Beta een gratis proeforganisatie. Er ontstaat geen lidmaatschap bij de afzender. De tijdelijke kaart bevat geen inspectierapporten of documenten.

Gebruik in de aparte online proefomgeving de API-instellingen ENV=qa en APP_URL=https://qa-910-1312.nen-1090-app.pages.dev. Alleen de vooraf goedgekeurde testhost wordt geaccepteerd. Houd de externe maildienst uitgeschakeld tot de bezorgproef is afgestemd.

Alleen een platformbeheerder wijst bedrijfsrollen toe vanuit het klantdossier. De inspecteur registreert inspecties. De lascoördinator kan bovendien een dossier beoordelen en vrijgeven. De interne lezer ziet gegevens binnen het bedrijf. Een externe kaartlezer heeft geen interne bedrijfsrol.

Controleer de persoonlijke weergave van Projecten en Lassen op twee browsers. Bewaar kolommen, tekstgrootte en filters. Bij een gelijktijdige wijziging krijgt het oudere venster een melding en kan de gebruiker opnieuw laden. Een rechtstreeks geopende filterlink gaat voor de opgeslagen selectie. De browser gebruikt echte sessiecookies, API-routes en PostgreSQL. Controleer de projectkiezer op dashboard en projectenlijst, aanmelding met één en twee bedrijven, een interne uitnodiging die uitsluitend de bedoelde collega kan openen, externe bevestiging, geweigerde toegang via het andere bedrijf en intrekking. Begin bij herhaling met een nieuwe database en een lege tijdelijke mailmap.
