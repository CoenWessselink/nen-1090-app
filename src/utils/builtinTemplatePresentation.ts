import catalogSource from '@/i18n/builtin-template-catalog.json';
import { getLanguage, type Language } from '@/i18n/language';

type Row = Record<string, unknown>;
type Text = Record<Language, string>;
type Item = { code: string; section_code: string; label: Text; help_text: Text };
type Template = { profile_code: string; version: number; name: Text; description: Text; items: Record<string, string> };
const catalog = catalogSource as { kind: string; templates: Record<string, Template>; sections: Record<string, Text>; items: Record<string, Item> };
const record = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown) => typeof value === 'string' ? value : '';
const present = (value: unknown) => value != null && value !== '';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sectionAliases = (item: Item) => [item.section_code, item.section_code.slice(0, 20), catalog.sections[item.section_code].nl, catalog.sections[item.section_code].nl.slice(0, 20)];
const own = <T>(values: Record<string, T>, key: string): T | undefined => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;

/** Server provenance authorizes presentation only; source objects are never changed. */
function recognizedTemplate(value: unknown) {
  const descriptor = record(value);
  const template = own(catalog.templates, text(descriptor.template_code));
  if (descriptor.kind !== catalog.kind || !uuid.test(text(descriptor.template_id)) || !template ||
      descriptor.template_version !== template.version || descriptor.profile_code !== template.profile_code) return null;
  return { descriptor, template };
}

function recognizedItem(value: unknown, source: unknown) {
  const known = recognizedTemplate(value);
  if (!known) return null;
  const row = record(source);
  const code = text(row.code || row.item_code || row.template_item_code || row.criterion_key);
  const reference = record(own(record(known.descriptor.items), code));
  const key = text(reference.catalog_key);
  const item = own(catalog.items, key);
  if (!item || item.code !== code || known.template.items[code] !== key || reference.section_code !== item.section_code) return null;
  // A code alone never translates a changed customer label or conflicting identity.
  if ([row.code, row.item_code, row.template_item_code].some(value => present(value) && text(value) !== code)) return null;
  if (present(row.criterion_key) && ![code, `${item.section_code}:${code}`].includes(text(row.criterion_key))) return null;
  const labels = [row.label, row.title, row.control_point].filter(present);
  if (!labels.length || labels.some(value => text(value) !== item.label.nl)) return null;
  if ([row.group, row.group_key, row.section_code, row.section_name].some(value => present(value) && !sectionAliases(item).includes(text(value)))) return null;
  return item;
}

export function builtinTemplateText(source: unknown, field: 'name' | 'description', raw: string, language = getLanguage()): string {
  const row = record(source);
  const known = recognizedTemplate(row.template_presentation);
  if (!known) return raw;
  const { descriptor, template } = known;
  if (text(row.template_id) && text(row.template_id) !== descriptor.template_id) return raw;
  if (text(row.template_code) && text(row.template_code) !== descriptor.template_code) return raw;
  if (row.template_version != null && row.template_version !== descriptor.template_version) return raw;
  // `version` on an inspection is its save counter, not its template version.
  if (text(row.code) && (text(row.code) !== descriptor.template_code || text(row.id) !== descriptor.template_id ||
      row.version != null && row.version !== descriptor.template_version)) return raw;
  return raw === template[field].nl ? template[field][language] : raw;
}

export function builtinItemText(descriptor: unknown, source: unknown, field: 'label' | 'help_text' | 'group', raw: string, language = getLanguage()): string {
  const item = recognizedItem(descriptor, source);
  if (!item) return raw;
  if (field === 'group') {
    const section = catalog.sections[item.section_code];
    // Persisted checks use a 20-character group key. Resolve it only through
    // this exact recognized snapshot item, never by matching arbitrary text.
    return section && sectionAliases(item).includes(raw) ? section[language] : raw;
  }
  return raw === item[field].nl ? item[field][language] : raw;
}

export function builtinSectionName(descriptor: unknown, source: unknown, language = getLanguage()): string {
  const section = record(source);
  const raw = text(section.name);
  const items = Array.isArray(section.items) ? section.items : [];
  const known = items.map(item => recognizedItem(descriptor, item)).find(item => item?.section_code === section.code);
  const labels = known && catalog.sections[known.section_code];
  return labels && raw === labels.nl ? labels[language] : raw;
}
