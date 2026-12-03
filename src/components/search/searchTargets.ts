import { t } from '@/i18n';
export type SearchGroup =
  'projects' | 'assemblies' | 'welds' | 'documents' | 'inspections';
export function searchTarget(
  group: SearchGroup,
  row: Record<string, unknown>,
): string | null {
  const id = String(row.id || '');
  const project = String(row.project_id || row.projectId || '');
  const enc = (value: string) => encodeURIComponent(value);
  if (group === 'projects' && id) return `/projecten/${enc(id)}/overzicht`;
  if (!project) return null;
  if (group === 'assemblies' && id)
    return `/projecten/${enc(project)}/overzicht?assembly=${enc(id)}#onderdelen`;
  if (group === 'welds' && id)
    return `/projecten/${enc(project)}/lassen/${enc(id)}/inspectie`;
  if (group === 'documents' && id)
    return `/projecten/${enc(project)}/documenten/${enc(id)}/viewer`;
  if (group === 'inspections' && row.weld_id)
    return `/projecten/${enc(project)}/lassen/${enc(String(row.weld_id))}/inspectie`;
  return null;
}
export function searchLabel(row: Record<string, unknown>) {
  return String(
    row.name ||
      row.title ||
      row.filename ||
      row.weld_number ||
      row.code ||
      t("Naam ontbreekt"),
  );
}
