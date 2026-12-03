import { t } from '@/i18n';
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
  return typeof value === 'string' ? value.trim() : '';
}

/** Display the canonical review requirements; presence and inspection scores
 * are deliberately not substitutes for dossier evidence or formal release. */
export function reportCompleteness(reviewState: unknown) {
  const requirements = record(reviewState).requirements;
  const rows: ReportRequirement[] = Array.isArray(requirements)
    ? requirements.map((value, index) => {
        const row = record(value);
        const satisfied = typeof row.satisfied === 'boolean' ? row.satisfied : null;
        const details = Array.isArray(row.details)
          ? row.details.map(text).filter(Boolean).join(' · ')
          : text(row.details);
        return {
          key: text(row.key) || `requirement-${index}`,
          label: text(row.label) || text(row.key) || t("Dossieronderdeel {value0}", { value0: index + 1 }),
          status: satisfied === true
            ? "Onderbouwd"
            : satisfied === false
              ? "Aanvulling nodig"
              : "Niet vastgesteld",
          detail: details || t("Geen toelichting aangeleverd."),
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
