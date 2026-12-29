import { t } from '@/i18n';

export interface StandardReference {
  code: string;
  description: string;
  publisher: 'ISO' | 'NEN' | 'AWS' | 'API' | 'ASME';
  source: string;
}

export interface ReferenceGroup {
  id: string;
  title: string;
  standards: StandardReference[];
}

function iso(code: string, page: number, description: string): StandardReference {
  return { code, description, publisher: 'ISO', source: `https://www.iso.org/standard/${page}.html` };
}

// Publisher pages are references only. Applicable editions and levels are
// determined by the project, never by these links or by the active catalogue.
export function standardReferences(): ReferenceGroup[] {
  return [
    {
      id: 'structure',
      title: t("Constructies en materiaal"),
      standards: [
        {
          code: 'EN 1090-1', publisher: 'NEN',
          description: t("Conformiteitsbeoordeling van dragende onderdelen van staal en aluminium."),
          source: 'https://www.nen.nl/nen-en-1090-1-2009-a1-2011-nl-169714',
        },
        {
          code: 'EN 1090-2', publisher: 'NEN',
          description: t("Technische eisen voor de uitvoering van staalconstructies."),
          source: 'https://www.nen.nl/nen-en-1090-2-2018-a1-2024-nl-326680',
        },
        {
          code: 'EN 1090-3', publisher: 'NEN',
          description: t("Technische eisen voor de uitvoering van aluminiumconstructies."),
          source: 'https://www.nen.nl/nen-en-1090-3-2019-en-258089',
        },
        {
          code: 'EN 1090-4', publisher: 'NEN',
          description: t("Koudgevormde stalen profielen en platen voor onder meer daken, vloeren en wanden."),
          source: 'https://www.nen.nl/nen-en-1090-4-2018-en-248350',
        },
        {
          code: 'EN 1090-5', publisher: 'NEN',
          description: t("Koudgevormde aluminium profielplaten voor daken, plafonds, vloeren en wanden."),
          source: 'https://www.nen.nl/nen-en-1090-5-2017-en-232018',
        },
        {
          code: 'EN 10204', publisher: 'NEN',
          description: t("Soorten keuringsdocumenten voor metalen producten, waaronder materiaalcertificaten."),
          source: 'https://www.nen.nl/nen-en-10204-2004-nl-98117',
        },
      ],
    },
    {
      id: 'quality',
      title: t("Kwaliteitsborging bij smeltlassen"),
      standards: [
        iso('ISO 3834-1', 81650, t("Keuze van het passende niveau van kwaliteitseisen voor smeltlassen van metalen.")),
        iso('ISO 3834-2', 81651, t("Uitgebreide kwaliteitseisen voor smeltlassen van metalen.")),
        iso('ISO 3834-3', 81652, t("Standaardkwaliteitseisen voor smeltlassen van metalen.")),
        iso('ISO 3834-4', 81653, t("Elementaire kwaliteitseisen voor smeltlassen van metalen.")),
        iso('ISO 3834-5', 80112, t("Documenten die van toepassing zijn bij het aantonen van conformiteit met deel 2, 3 of 4.")),
      ],
    },
    {
      id: 'people',
      title: t("Personeel en kwalificaties"),
      standards: [
        iso('ISO 14731', 68893, t("Taken en verantwoordelijkheden van de lascoördinatie.")),
        iso('ISO 9606-1', 54936, t("Kwalificatie van lassers voor smeltlassen van staal.")),
        iso('ISO 9606-2', 40769, t("Kwalificatie van lassers voor smeltlassen van aluminium en aluminiumlegeringen.")),
        iso('ISO 14732', 82980, t("Kwalificatie van bedieners en instellers voor gemechaniseerd en automatisch lassen.")),
        iso('ISO 9712', 75614, t("Kwalificatie en certificatie van personeel voor niet-destructief onderzoek (NDO).")),
      ],
    },
    {
      id: 'procedure',
      title: t("Lasmethode en kwalificatie"),
      standards: [
        iso('ISO 15607', 71495, t("Algemene regels voor het vastleggen en kwalificeren van lasmethoden voor metalen.")),
        iso('ISO 15609-1', 75556, t("Inhoud van de lasmethodebeschrijving (WPS) voor booglassen.")),
        iso('ISO 15614-1', 51792, t("Lasmethodebeproeving voor boog- en gaslassen van staal en booglassen van nikkel en nikkellegeringen.")),
        iso('ISO 15614-2', 82483, t("Lasmethodebeproeving voor booglassen van aluminium en aluminiumlegeringen.")),
        iso('ISO 15614-8', 57927, t("Lasmethodebeproeving voor verbindingen van pijpen aan pijpplaten.")),
      ],
    },
    {
      id: 'drawing',
      title: t("Tekening, voorbereiding en maatvoering"),
      standards: [
        iso('ISO 2553', 72740, t("Lassymbolen op technische tekeningen.")),
        iso('ISO 4063', 75108, t("Benamingen en referentienummers voor onder meer lasprocessen en snijprocessen.")),
        iso('ISO 6947', 72741, t("Aanduidingen voor lasposities.")),
        iso('ISO 9692-1', 62520, t("Vormen van lasnaadvoorbereiding voor verschillende lasprocessen bij staal.")),
        iso('ISO 13920', 86032, t("Algemene toleranties voor lengtes, hoeken, vorm en plaats van gelaste constructies.")),
      ],
    },
    {
      id: 'imperfections',
      title: t("Onvolkomenheden en kwaliteitsniveaus"),
      standards: [
        iso('ISO 6520-1', 40229, t("Indeling van geometrische onvolkomenheden bij smeltlassen.")),
        iso('ISO 5817', 80209, t("Kwaliteitsniveaus voor onvolkomenheden in smeltlassen van staal, nikkel, titanium en hun legeringen. Straallassen valt buiten het toepassingsgebied.")),
        iso('ISO 10042', 70566, t("Kwaliteitsniveaus voor onvolkomenheden in booglassen van aluminium en aluminiumlegeringen.")),
      ],
    },
    {
      id: 'methods',
      title: t("NDO · Onderzoeksmethoden"),
      standards: [
        iso('ISO 17635', 85705, t("Algemene regels voor niet-destructief onderzoek van lassen in metalen.")),
        iso('ISO 17637', 67259, t("Visueel onderzoek (VT) van smeltlasverbindingen.")),
        iso('ISO 17638', 67261, t("Magnetisch onderzoek (MT) van lassen in ferromagnetische materialen.")),
        iso('ISO 3452-1', 75696, t("Algemene principes van penetrantonderzoek (PT).")),
        iso('ISO 17640', 75737, t("Technieken, onderzoeksniveaus en evaluatie bij ultrasoon onderzoek (UT) van lassen.")),
        iso('ISO 17636-1', 78319, t("Radiografisch onderzoek (RT) van lassen met röntgen- of gammastraling en film.")),
        iso('ISO 17636-2', 78320, t("Radiografisch onderzoek (RT) van lassen met digitale detectoren.")),
        iso('ISO 13588', 72747, t("Geautomatiseerd ultrasoon onderzoek met phased array (PAUT) van lassen.")),
        iso('ISO 10863', 75443, t("Ultrasoon onderzoek van lassen met de diffractietechniek TOFD.")),
      ],
    },
    {
      id: 'acceptance',
      title: t("NDO · Acceptatieniveaus"),
      standards: [
        iso('ISO 23278', 62316, t("Acceptatieniveaus voor indicaties bij magnetisch onderzoek (MT) van lassen in ferromagnetisch staal.")),
        iso('ISO 23277', 62315, t("Acceptatieniveaus voor indicaties bij penetrantonderzoek (PT) van lassen.")),
        iso('ISO 11666', 69610, t("Acceptatieniveaus voor ultrasoon onderzoek (UT) van volledig doorgelaste verbindingen in ferritisch staal.")),
        iso('ISO 10675-1', 79616, t("Acceptatieniveaus voor radiografisch onderzoek (RT) van lassen in staal, nikkel, titanium en hun legeringen.")),
        iso('ISO 10675-2', 79617, t("Acceptatieniveaus voor radiografisch onderzoek (RT) van lassen in aluminium en aluminiumlegeringen.")),
        iso('ISO 19285', 64266, t("Acceptatieniveaus voor ultrasoon onderzoek met phased array (PAUT) van lassen.")),
        iso('ISO 15626', 72746, t("Acceptatieniveaus voor TOFD-onderzoek van volledig doorgelaste verbindingen in ferritisch staal.")),
      ],
    },
    {
      id: 'codes',
      title: t("Amerikaanse lascodes"),
      standards: [
        {
          code: 'AWS D1.1', publisher: 'AWS',
          description: t("Laseisen voor dragende staalconstructies."),
          source: 'https://www.aws.org/standards-and-publications/codes-and-standards/d1-1/',
        },
        {
          code: 'AWS D1.2', publisher: 'AWS',
          description: t("Laseisen voor dragende aluminiumconstructies."),
          source: 'https://www.aws.org/standards-and-publications/codes-and-standards/d1-2/',
        },
        {
          code: 'AWS D1.6', publisher: 'AWS',
          description: t("Laseisen voor constructies van roestvast staal (RVS)."),
          source: 'https://pubs.aws.org/p/2108',
        },
        {
          code: 'ASME IX', publisher: 'ASME',
          description: t("ASME BPVC Section IX voor kwalificaties bij lassen, hardsolderen en thermisch verbinden."),
          source: 'https://www.asme.org/codes-standards/find-codes-standards/bpvc-ix-bpvc-section-ix-welding-brazing-fusing-qualifications',
        },
        {
          code: 'API 1104', publisher: 'API',
          description: t("Lassen van pijpleidingen en bijbehorende installaties."),
          source: 'https://www.api.org/products-and-services/standards/important-standards-announcements/1104',
        },
      ],
    },
  ];
}
