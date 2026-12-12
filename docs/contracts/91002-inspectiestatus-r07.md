# Terugmelding uit WeldInspectPro naar Planning

De inspecteur opent vanuit een voorwaarde in de dagplanning de gekoppelde inspectie. Houd het oorspronkelijke venster open in hetzelfde browserprofiel. De eenmalige verbinding verloopt na 15 minuten. Ondersteund zijn de appdomeinen van Planning op .com en .nl, planning-cop.pages.dev en de R05-testomgeving.

Kies **Terug naar Planning met inspectiestatus** voor een opgeslagen inspectie. Vink voor een nieuwe beoordeling desgewenst vooraf de eenmalige terugkeer na **Opslaan** aan. Verdergaan naar een volgende las kiest een andere route. De terugkeer wacht op een geslaagde opslag, een afgeronde upload en een nieuwe lezing van exact dezelfde revisie. Bij een afwijkende versie controleert de inspecteur opnieuw. Een conflict, ontbrekende rechten en een andere las of projectcode leveren geen automatische overdracht op.

Planning toont het resultaat en het tijdstip. De beoordelingen zijn conform, afwijking, controle nodig, gerepareerd met nacontrole en nog niet beoordeeld. De voorwaarde en de planning blijven ongewijzigd. De gebruiker beslist over de vrijgave. Foto's, opmerkingen en toegangssleutels blijven in WeldInspectPro. Er is geen achtergrondkoppeling tussen afzonderlijke apparaten.

## Aansluiting op 91001 en 91003

De nieuwe bediening staat bij de bestaande inspectie. De gebruikerssessie en de inspectie-API van WeldInspectPro blijven leidend. De kaart voor projectuitnodigingen van 91001 en de projectkiezer van 91003 zijn behouden. De integratie is gebaseerd op eae25f98. Het bijbehorende Planning-bestand is js/core/weld-return.js met de retourpagina in dezelfde map.

## Test

Zet CWS_PLANNING_CHECKOUT op de overeenkomstige Planning-werkmap. Voer node tests/planning-return-91002.mjs uit in de app met Playwright, Chromium en esbuild. De TypeScript-controle van de inspectie en haar imports en de lokale browserproef slaagden. De proef gebruikt de echte dialoog, retourcomponent en API-client met nagebootste serverantwoorden. Gecontroleerd zijn de vijf uitkomsten, eenmalige toestemming, lopende bewerkingen, gewijzigde revisie, 403, onjuist lasnummer, bedrijfswissel en onbekende herkomst. Geen echte inspectie of externe productieomgeving is aangepast.
