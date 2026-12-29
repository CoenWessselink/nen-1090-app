import type { DossierReview } from "@/api/workflow";
import { t } from "@/i18n";

type Requirement = DossierReview["requirements"][number];
type Blocker = DossierReview["blockers"][number];

// These are server-authored fields in dossier_review_service._build_source.
// A matching label or message alone does not establish system provenance.
const labels = new Map<string, string>([
  ["project", "Projectgegevens"],
  ["inspections", "Inspecties en controlebasis"],
  ["wps", "WPS / WPQR"],
  ["materials", "Materialen"],
  ["qualifications", "Lasserkwalificaties"],
  ["documents", "Documenten en geldigheid"],
  ["findings", "Afwijkingen en herinspecties"],
]);

const blockerSources = {
  MANUFACTURER_MISSING: "Vul de fabrikant in bij de bedrijfsgegevens.",
  ACCEPTANCE_LEVEL_MISSING: "Leg het aanvaardingsniveau vast bij de projectuitgangspunten.",
  PROJECT_METADATA_INCOMPLETE: "Projectnaam, projectnummer en uitvoeringsklasse moeten expliciet zijn vastgelegd.",
  NORM_PROFILE_MISSING: "Kies expliciet een actief normprofiel voor het project.",
  NO_WELDS: "Er zijn geen lassen in dit dossier geregistreerd.",
  INSPECTION_NOT_CONFORM: "Las {weld} heeft nog geen volledige conforme inspectie.",
  INSPECTION_TEMPLATE_MISSING: "Las {weld} heeft geen vastgelegde controlebasis.",
  CHECK_ATTRIBUTION_MISSING: "Controle {criterion} van las {weld} mist een aantoonbare beoordeling.",
  INSPECTION_EVIDENCE_MISSING: "Bewijs voor las {weld} is niet meer beschikbaar.",
  MISSING_WPS: "WPS / WPQR is nog niet aan het project gekoppeld.",
  MISSING_MATERIALS: "Materiaalonderbouwing is nog niet aan het project gekoppeld.",
  MISSING_QUALIFICATIONS: "Lasserkwalificaties is nog niet aan het project gekoppeld.",
  INVALID_WPS_LINK: "Een gekoppelde bron voor wps / wpqr ontbreekt of hoort niet bij dit bedrijf.",
  INVALID_MATERIALS_LINK: "Een gekoppelde bron voor materiaalonderbouwing ontbreekt of hoort niet bij dit bedrijf.",
  INVALID_QUALIFICATIONS_LINK: "Een gekoppelde bron voor lasserkwalificaties ontbreekt of hoort niet bij dit bedrijf.",
  INACTIVE_SOURCE: "Bron {code} is niet actief.",
  SOURCE_EVIDENCE_MISSING: "Bron {code} heeft geen opgeslagen bewijsdocument.",
  PROJECT_DOCUMENTS_MISSING: "Koppel de projectdocumenten aan het dossier.",
  INVALID_VALIDITY_DATE: "De geldigheidsdatum van {filename} kan niet worden beoordeeld.",
  EVIDENCE_EXPIRED: "De geldigheid van {filename} is verlopen.",
};

const blockerTemplates = new Map(Object.entries(blockerSources).map(([code, source]) => {
  const keys: string[] = [];
  const pattern = source.split(/(\{\w+\})/g).map(part => {
    const field = /^\{(\w+)\}$/.exec(part);
    if (field) {
      keys.push(field[1]);
      return "([\\s\\S]*?)";
    }
    return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return [code, { source, keys, pattern: new RegExp(`^${pattern}$`) }];
}));

export function dossierRequirementLabel(requirement: Requirement): string {
  return labels.get(requirement.key) === requirement.label ? t(requirement.label) : requirement.label;
}

/** OPEN_NONCONFORMITY and unknown codes contain customer or unrecognized text. */
export function dossierBlockerMessage(blocker: Blocker): string {
  const template = blockerTemplates.get(blocker.code);
  if (!template) return blocker.message;
  // The API supplies a rendered sentence, not separate interpolation values.
  // Preserve it when a customer criterion or weld number makes the boundary
  // ambiguous; choosing a split would translate part of that customer value.
  if (blocker.code === "CHECK_ATTRIBUTION_MISSING" && blocker.message.split(" van las ").length !== 2)
    return blocker.message;
  const match = template.pattern.exec(blocker.message);
  if (!match || match[0] !== blocker.message) return blocker.message;
  const values: Record<string, string> = {};
  template.keys.forEach((key, index) => { values[key] = match[index + 1]; });
  // Weld numbers, criterion keys, source codes and filenames stay byte-for-byte
  // inside the translated sentence; they never enter a translation dictionary.
  return t(template.source, values);
}

export function dossierRequirementDetails(requirement: Requirement, blockers: Blocker[]): string {
  const details = typeof requirement.details === "string" ? [requirement.details]
    : Array.isArray(requirement.details) ? requirement.details.filter((value): value is string => typeof value === "string") : [];
  return details.map(detail => {
    if (!labels.has(requirement.key)) return detail;
    if (requirement.satisfied) {
      if (requirement.key === "findings" && detail === "Geen open afwijkingen of herinspecties.")
        return t("Geen open afwijkingen of herinspecties.");
      if (detail === "Bronnen aanwezig; inhoudelijke beoordeling door bevoegde beoordelaar vereist.")
        return t("Bronnen aanwezig; inhoudelijke beoordeling door bevoegde beoordelaar vereist.");
      if (detail === "Bronnen aanwezig; inhoudelijke beoordeling vereist.")
        return t("Bronnen aanwezig; inhoudelijke beoordeling vereist.");
    }
    const blocker = blockers.find(item => item.section === requirement.key && item.message === detail);
    return blocker ? dossierBlockerMessage(blocker) : detail;
  }).join(" · ");
}
