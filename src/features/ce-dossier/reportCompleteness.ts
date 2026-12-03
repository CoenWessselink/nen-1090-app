import { t } from '@/i18n';
import type { DossierReview } from '@/api/workflow';
import { dossierRequirementDetails, dossierRequirementLabel } from './dossierReviewLanguage';
type RecordData = Record<string, unknown>;

export type ReportRequirement = {
  key: string;
  label: string;
  status: 'Onderbouwd' | 'Aanvulling nodig' | 'Niet vastgesteld';
  detail: string;
  satisfied: boolean | null;
};

function record(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordData)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '';
}

/** Display the canonical review requirements; presence and inspection scores
 * are deliberately not substitutes for dossier evidence or formal release. */
export function reportCompleteness(reviewState: unknown) {
  const state = record(reviewState);
  const requirements = state.requirements;
  const blockers: DossierReview['blockers'] = Array.isArray(state.blockers)
    ? state.blockers.flatMap(value => {
        const row = record(value);
        return typeof row.code === 'string' && typeof row.message === 'string'
          ? [{ code: row.code, message: row.message, section: typeof row.section === 'string' ? row.section : undefined }]
          : [];
      })
    : [];
  const rows: ReportRequirement[] = Array.isArray(requirements)
    ? requirements.map((value, index) => {
        const row = record(value);
        const satisfied = typeof row.satisfied === 'boolean' ? row.satisfied : null;
        const requirement = {
          key: text(row.key) || `requirement-${index}`,
          label: text(row.label) || text(row.key) || t("Dossieronderdeel {value0}", { value0: index + 1 }),
          satisfied: satisfied === true,
          details: Array.isArray(row.details) ? row.details.map(text).filter(Boolean) : text(row.details),
        };
        return {
          key: requirement.key,
          label: dossierRequirementLabel(requirement),
          status: satisfied === true
            ? "Onderbouwd"
            : satisfied === false
              ? "Aanvulling nodig"
              : "Niet vastgesteld",
          detail: dossierRequirementDetails(requirement, blockers) || t("Geen toelichting aangeleverd."),
          satisfied,
        };
      })
    : [];
  const total = rows.length;
  const satisfied = rows.filter((row) => row.satisfied === true).length;
  return {
    rows,
    total,
    satisfied,
    percentage: total ? Math.round((satisfied / total) * 100) : null,
  };
}
