import { t } from '@/i18n';
import { ApiError, apiRequest } from '@/api/client';

export type NormRuntimeRecord = Record<string, unknown>;

export type NormRuntimeCounts = {
  systems: number;
  standards: number;
  profiles: number;
  templates: number;
  template_items: number;
  ce_blockers: number;
};

export type NormRuntimeResponse = {
  success: boolean;
  systems: NormRuntimeRecord[];
  standards: NormRuntimeRecord[];
  profiles: NormRuntimeRecord[];
  templates: NormRuntimeRecord[];
  counts: NormRuntimeCounts;
  runtime_mode: string;
  degraded?: boolean;
  source?: string;
};

function asRecord(payload: unknown): NormRuntimeRecord {
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload as NormRuntimeRecord)
    : {};
}

function asArray(payload: unknown): NormRuntimeRecord[] {
  if (Array.isArray(payload))
    return payload.filter(
      (item) => item && typeof item === 'object',
    ) as NormRuntimeRecord[];
  const record = asRecord(payload);
  if (Array.isArray(record.items)) return asArray(record.items);
  if (Array.isArray(record.data)) return asArray(record.data);
  if (Array.isArray(record.results)) return asArray(record.results);
  return [];
}

function bool(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string')
    return ['true', '1', 'yes', 'ja'].includes(value.toLowerCase());
  return Boolean(value);
}

function normalizeTemplateItem(
  item: unknown,
  index: number,
  section?: NormRuntimeRecord,
): NormRuntimeRecord {
  const record = asRecord(item);
  const criterionCode = String(
    record.code || record.item_code || record.criterion_key || '',
  );
  if (!criterionCode)
    throw new Error(
      t("Een opgeslagen controlepunt heeft geen geldige criteriumcode."),
    );
  const sectionCode = String(
    record.section_code || section?.code || section?.section_code || 'general',
  );
  const sectionName = String(
    record.section_name ||
      section?.name ||
      section?.section_name ||
      record.group ||
      t("Algemeen"),
  );
  const acceptanceRule = asRecord(record.acceptance_rule_json);

  return {
    ...record,
    temp_id: String(
      record.temp_id ||
        record.id ||
        record.code ||
        `${sectionCode}-${index + 1}`,
    ),
    id: String(
      record.id ||
        record.temp_id ||
        record.code ||
        `${sectionCode}-${index + 1}`,
    ),
    code: criterionCode,
    title: String(
      record.title ||
        record.label ||
        record.name ||
        record.code ||
        criterionCode,
    ),
    label: String(
      record.label ||
        record.title ||
        record.name ||
        record.code ||
        criterionCode,
    ),
    group: String(record.group || record.category || sectionName),
    section_code: sectionCode,
    section_name: sectionName,
    norm_reference: String(
      record.norm_reference || record.norm || record.norm_code || '',
    ),
    category: String(record.category || record.group || sectionName),
    input_type: String(record.input_type || 'status'),
    result_type: String(record.result_type || 'conformity'),
    required: bool(record.required, true),
    allow_na: bool(record.allow_na, false),
    requires_photo: bool(
      record.requires_photo ?? acceptanceRule.requires_photo,
      false,
    ),
    requires_document: bool(
      record.requires_document ?? acceptanceRule.requires_document,
      false,
    ),
    blocks_release: bool(
      record.blocks_release ?? acceptanceRule.blocks_ce_release,
      true,
    ),
    default_status: 'not_reviewed',
    severity_on_fail: String(
      record.severity_on_fail || record.severity || 'major',
    ),
    description: String(
      record.description || record.help_text || record.comment || '',
    ),
    sort_order: Number(record.sort_order || index + 1),
  };
}

function flattenTemplateItems(
  template: NormRuntimeRecord,
): NormRuntimeRecord[] {
  const directItems = asArray(template.items_json).length
    ? asArray(template.items_json)
    : asArray(template.items);
  if (directItems.length)
    return directItems.map((item, index) => normalizeTemplateItem(item, index));
  return asArray(template.sections).flatMap((section) =>
    asArray(section.items).map((item, index) =>
      normalizeTemplateItem(item, index, section),
    ),
  );
}

function normalizeSections(
  template: NormRuntimeRecord,
  items: NormRuntimeRecord[],
): NormRuntimeRecord[] {
  const sections = asArray(template.sections);
  if (sections.length) {
    return sections.map((section) => {
      const code = String(section.code || section.section_code || 'general');
      const sectionItems = asArray(section.items).map((item, index) =>
        normalizeTemplateItem(item, index, section),
      );
      return {
        ...section,
        code,
        name: String(section.name || section.section_name || code),
        items: sectionItems.length
          ? sectionItems
          : items.filter(
              (item) => String(item.section_code || 'general') === code,
            ),
      };
    });
  }

  const grouped = new Map<string, NormRuntimeRecord[]>();
  items.forEach((item) => {
    const code = String(item.section_code || 'general');
    grouped.set(code, [...(grouped.get(code) || []), item]);
  });

  return Array.from(grouped.entries()).map(([code, rows], index) => ({
    code,
    name: String(rows[0]?.section_name || rows[0]?.group || code),
    sort_order: index + 1,
    items: rows,
  }));
}

function excFromTemplate(template: NormRuntimeRecord): string {
  const raw = String(
    template.exc_class ||
      template.execution_class ||
      template.profile_code ||
      template.code ||
      '',
  ).toUpperCase();
  return raw.match(/EXC[1-4]/)?.[0] || '';
}

function normalizeTemplate(
  template: unknown,
  index: number,
): NormRuntimeRecord {
  const record = asRecord(template);
  const items = flattenTemplateItems(record);
  const code = String(
    record.code || record.template_code || record.profile_code || '',
  );
  if (!record.id && !code)
    throw new Error(
      t("Inspectietemplate {value0} heeft geen geldige bronidentiteit.", { value0: index + 1 }),
    );
  const locked = !record.tenant_id || bool(record.is_locked, true);
  const version = Number(record.version ?? record.template_version);

  return {
    ...record,
    id: String(record.id || code),
    code,
    name: String(record.name || record.title || code || t("Naam niet vastgelegd")),
    profile_code: String(record.profile_code || record.profile || code),
    exc_class: excFromTemplate(record),
    norm: String(record.norm || record.norm_reference || ''),
    template_type: String(record.template_type || 'weld'),
    version: Number.isInteger(version) && version > 0 ? version : null,
    is_active: bool(record.is_active, true),
    is_default: bool(record.is_default, false),
    is_locked: locked,
    is_tenant_template: bool(record.is_tenant_template, !locked),
    tenant_id: record.tenant_id ?? null,
    item_count: Number(record.item_count || items.length),
    items,
    items_json: items,
    sections: normalizeSections(record, items),
    sort_order: Number(record.sort_order || index + 1),
  };
}

function countsFromPayload(
  payload: unknown,
  systems: NormRuntimeRecord[],
  standards: NormRuntimeRecord[],
  profiles: NormRuntimeRecord[],
  templates: NormRuntimeRecord[],
): NormRuntimeCounts {
  const source = asRecord(asRecord(payload).counts);
  const templateItems = templates.reduce(
    (sum, template) =>
      sum + asArray(template.items_json || template.items).length,
    0,
  );
  const ceBlockers = templates.reduce(
    (sum, template) =>
      sum +
      asArray(template.items_json || template.items).filter((item) =>
        bool(item.blocks_release, false),
      ).length,
    0,
  );

  return {
    systems: Number(source.systems || systems.length),
    standards: Number(source.standards || standards.length),
    profiles: Number(source.profiles || profiles.length),
    templates: Number(source.templates || templates.length),
    template_items: Number(
      source.template_items || source.items || templateItems,
    ),
    ce_blockers: Number(source.ce_blockers || source.blockers || ceBlockers),
  };
}

export function normalizeNormRuntime(
  payload: unknown,
  source = 'runtime',
): NormRuntimeResponse {
  const record = asRecord(payload);
  if (
    !Array.isArray(record.templates) ||
    record.success === false ||
    record.degraded === true
  )
    throw new ApiError(
      t("De normbibliotheek is onvolledig. Probeer opnieuw of neem contact op met je beheerder."),
      503,
    );
  const systems = asArray(record.systems);
  const standards = asArray(record.standards);
  const profiles = asArray(record.profiles);
  const templates = asArray(record.templates).map(normalizeTemplate);

  return {
    success: record.success !== false,
    systems,
    standards,
    profiles,
    templates,
    counts: countsFromPayload(record, systems, standards, profiles, templates),
    runtime_mode: String(record.runtime_mode || source),
    degraded: bool(record.degraded, false),
    source,
  };
}

export async function getNormRuntime(): Promise<NormRuntimeResponse> {
  return normalizeNormRuntime(
    await apiRequest<unknown>('/norms/runtime'),
    'runtime',
  );
}

export function normRuntimeTemplatesAsList(runtime: NormRuntimeResponse) {
  return {
    items: runtime.templates,
    total: runtime.templates.length,
    page: 1,
    limit: runtime.templates.length || 25,
    counts: runtime.counts,
    runtime_mode: runtime.runtime_mode,
    degraded: runtime.degraded,
  };
}
