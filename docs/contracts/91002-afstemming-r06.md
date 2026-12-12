# 91002 • WeldInspectPro • 12 december 2026

De [melding van 91001](https://github.com/CoenWessselink/planning/blob/29f0d492601f5c37d749fcf27323c33824d80eb7/docs/contracts/91001-afstemming-91002-91003.md) is verwerkt. De bestaande gedeelde projectkiezer staat nu op de projectenlijst, zowel in de tabel als op smalle schermen met kaarten. De gewone zoekinvoer blijft beschikbaar als de gedeelde component ontbreekt.

- **91001** • De bestaande projectenquery bepaalt de beschikbare resultaten. Geen afzonderlijk projectregister of nieuwe rechten. De lijst gebruikt de bestaande paginering met twintig resultaten per pagina. Bij openen gaat de gebruiker met het gekozen project-ID naar het overzicht. De terugroute bevat de zoekopdracht en status.
- **91003** • De bestaande werkbalk en alleen-lezenweergave zijn behouden. Escape herstelt de zoektekst van vóór het typen. De geselecteerde optie blijft gemarkeerd als een vernieuwde lijst hetzelfde project bevat.

## Bewijs en grenzen

De TypeScript-controle van de projectenpagina en de bijbehorende geïmporteerde bronbestanden is geslaagd. De browsertest van de React-pagina slaagde in Chrome op 1366 en 390 pixels. Getest zijn typen, Escape, wissen, resultaten verversen, pijltoetsen, Enter, terugkeren en aanklikken. De test gebruikt gesimuleerde projectresultaten en leesrechten. Het is geen integrale productiebouw of proef met klantgegevens.

Herhalen vanuit de projectmap met node tests/project-picker-91002.mjs en de geïnstalleerde ontwikkelafhankelijkheden. De afbeeldingen tonen de testpagina zonder de rest van de app en zonder de kopfoto.

[Desktop](../evidence/91002-r06/desktop.png) · [Mobiel](../evidence/91002-r06/mobiel.png)
