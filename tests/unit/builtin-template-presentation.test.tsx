import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import catalog from '@/i18n/builtin-template-catalog.json';
import postgres from '../fixtures/builtin-template-postgres.json';
import { normalizeInspectionPayload } from '@/api/inspectionRuntime';
import { setLanguage } from '@/i18n/language';
import { builtinItemText, builtinSectionName, builtinTemplateText } from '@/utils/builtinTemplatePresentation';
import { RenderWeldControlsTable } from '@/features/ce-dossier/ceReportInspectionControls';

const source = catalog.items.project_specification_checked;
const descriptor = {
  kind: 'builtin_en_iso_v1', template_id: 'ba046027-c975-49f5-bdb9-4390d16a9d36', template_code: 'EU_EXC2_STANDARD_WELD_V1',
  template_version: 1, profile_code: 'EU_EXC2_STANDARD',
  items: { project_specification_checked: { catalog_key: 'project_specification_checked', section_code: 'project_documentation' } },
};
const item = { code: source.code, criterion_key: source.code, label: source.label.nl, title: source.label.nl, help_text: source.help_text.nl, group: 'project_documentatio', comment: 'Projectspecificatie en tekening gecontroleerd — eigen notitie' };
const template = { id: 'ba046027-c975-49f5-bdb9-4390d16a9d36', code: descriptor.template_code, name: catalog.templates.EU_EXC2_STANDARD_WELD_V1.name.nl, template_presentation: descriptor };
afterEach(() => act(() => setLanguage('nl', false)));

describe('strict built-in template presentation', () => {
  it.each(['nl', 'de', 'en'] as const)('presents exact source text and saved group keys in %s without mutation', language => {
    const before = JSON.stringify({ descriptor, item, template });
    expect(builtinTemplateText(template, 'name', template.name, language)).toBe(catalog.templates.EU_EXC2_STANDARD_WELD_V1.name[language]);
    expect(builtinItemText(descriptor, item, 'label', item.label, language)).toBe(source.label[language]);
    expect(builtinItemText(descriptor, item, 'help_text', item.help_text, language)).toBe(source.help_text[language]);
    for (const raw of ['project_documentation', 'project_documentatio', 'Project- en documentcontrole', 'Project- en document']) {
      expect(builtinItemText(descriptor, item, 'group', raw, language)).toBe(catalog.sections.project_documentation[language]);
    }
    expect(builtinSectionName(descriptor, { code: 'project_documentation', name: catalog.sections.project_documentation.nl, items: [item] }, language)).toBe(catalog.sections.project_documentation[language]);
    expect(JSON.stringify({ descriptor, item, template })).toBe(before);
  });
  it('presents all 37 real PostgreSQL draft and saved controls, retaining their original fields and absent saved help', () => {
    const before = JSON.stringify(postgres);
    for (const stage of [postgres.draft, postgres.saved]) {
      const run = normalizeInspectionPayload(stage, stage.project_id, stage.weld_id);
      expect(run.results).toHaveLength(37);
      for (const language of ['nl', 'de', 'en'] as const) {
        expect(builtinTemplateText(run, 'name', run.template_name!, language)).toBe(catalog.templates.EU_EXC2_STANDARD_WELD_V1.name[language]);
        for (const check of run.results!) {
          const reference = stage.template_presentation.items[check.code as keyof typeof stage.template_presentation.items];
          const source = catalog.items[reference.catalog_key as keyof typeof catalog.items];
          expect(builtinItemText(run.template_presentation, check, 'label', check.label, language)).toBe(source.label[language]);
          expect(builtinItemText(run.template_presentation, check, 'group', check.group!, language)).toBe(catalog.sections[source.section_code as keyof typeof catalog.sections][language]);
          if (stage.persisted) expect(check.help_text).toBeUndefined();
          else expect(builtinItemText(run.template_presentation, check, 'help_text', check.help_text!, language)).toBe(source.help_text[language]);
        }
      }
    }
    expect(JSON.stringify(postgres)).toBe(before);
  });
  it('keeps missing, copied, changed, future and mismatched provenance verbatim', () => {
    for (const bad of [undefined, {}, { ...descriptor, kind: 'tenant_copy' }, { ...descriptor, template_code: 'COPY_EU_EXC2_STANDARD_WELD_V1' }, { ...descriptor, template_code: '__proto__' }, { ...descriptor, template_version: 2 }, { ...descriptor, profile_code: 'EU_EXC3_ADVANCED' }, { ...descriptor, template_id: '' }, { ...descriptor, template_id: 'not-a-uuid' }]) {
      expect(builtinItemText(bad, item, 'label', item.label, 'en')).toBe(item.label);
      expect(builtinItemText(bad, item, 'group', item.group, 'en')).toBe(item.group);
      expect(builtinTemplateText({ ...template, template_presentation: bad }, 'name', template.name, 'en')).toBe(template.name);
    }
    expect(builtinTemplateText({ ...template, id: 'other' }, 'name', template.name, 'en')).toBe(template.name);
    expect(builtinTemplateText({ ...template, code: 'TENANT_example' }, 'name', template.name, 'en')).toBe(template.name);
    expect(builtinTemplateText(template, 'name', 'Mijn eigen lasinspectie', 'en')).toBe('Mijn eigen lasinspectie');
    for (const mismatch of [{ ...template, version: 2 }, { ...template, template_version: 2 }]) {
      expect(builtinTemplateText(mismatch, 'name', template.name, 'en')).toBe(template.name);
    }
    const saved = { template_id: template.id, template_name: template.name, template_version: 1, version: 2, template_presentation: descriptor };
    expect(builtinTemplateText(saved, 'name', saved.template_name, 'en')).toBe(catalog.templates.EU_EXC2_STANDARD_WELD_V1.name.en);
    expect(saved).toMatchObject({ template_version: 1, version: 2 });
  });
  it('does not translate unknown or customized items, comments or arbitrary short group names', () => {
    for (const changed of [{ ...item, label: 'Eigen label' }, { ...item, title: 'Eigen titel' }, { ...item, code: 'CUSTOM' }, { ...item, item_code: 'OTHER' }, { ...item, criterion_key: 'other:project_specification_checked' }, { ...item, control_point: 'Eigen punt' }, { ...item, group: 'Eigen groep' }, { ...item, group_key: 'material_traceabilit' }, { ...item, section_code: 'material_traceability' }, { ...item, section_name: 'Eigen sectie' }]) {
      expect(builtinItemText(descriptor, changed, 'label', item.label, 'en')).toBe(item.label);
    }
    expect(builtinItemText({ ...descriptor, items: {} }, item, 'group', item.group, 'en')).toBe(item.group);
    expect(builtinItemText(descriptor, item, 'help_text', 'Eigen instructie', 'en')).toBe('Eigen instructie');
    expect(builtinItemText(descriptor, item, 'label', item.comment, 'en')).toBe(item.comment);
    expect(builtinItemText(descriptor, item, 'group', 'project', 'en')).toBe('project');
    expect(builtinItemText(descriptor, item, 'group', 'material_traceabilit', 'en')).toBe('material_traceabilit');
  });
  it('requires the catalog variant matching the exact execution-class template', () => {
    const source = catalog.items.execution_class_confirmed_EXC2;
    const row = { code: 'execution_class_confirmed', label: source.label.nl };
    const good = { ...descriptor, items: { execution_class_confirmed: { catalog_key: 'execution_class_confirmed_EXC2', section_code: 'project_documentation' } } };
    expect(builtinItemText(good, row, 'label', row.label, 'de')).toBe('Ausführungsklasse EXC2 bestätigt');
    expect(builtinItemText({ ...good, items: { execution_class_confirmed: { catalog_key: 'execution_class_confirmed_EXC3', section_code: 'project_documentation' } } }, row, 'label', row.label, 'de')).toBe(row.label);
  });
  it('presents HTML report controls through their current inspection descriptor and preserves customer notes', () => {
    const inspections = [{ id: 'inspection', weld_id: 'weld', persisted: true, checks: [{ ...item, status: 'conform', measured_value: '2' }] }];
    const original = JSON.stringify(inspections);
    act(() => setLanguage('de', false));
    const view = render(<RenderWeldControlsTable weld={{ id: 'weld' }} inspections={inspections} presentations={{ inspection: descriptor }} />);
    expect(screen.getByText('Projekt- und Dokumentenprüfung')).toBeVisible();
    expect(screen.getByText('Projektspezifikation und Zeichnung geprüft')).toBeVisible();
    expect(screen.getByText(item.comment)).toBeVisible();
    act(() => setLanguage('en', false));
    expect(screen.getByText('Project and document checks')).toBeVisible();
    expect(screen.getByText('Project specification and drawing checked')).toBeVisible();
    view.rerender(<RenderWeldControlsTable weld={{ id: 'weld' }} inspections={inspections} presentations={{ historical: descriptor }} />);
    expect(screen.getByText(item.label)).toBeVisible();
    expect(screen.getByText(item.group)).toBeVisible();
    expect(JSON.stringify(inspections)).toBe(original);
  });
});
