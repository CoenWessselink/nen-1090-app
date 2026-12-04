import { t, useLanguage } from '@/i18n';
import { builtinTemplateText, builtinItemText } from '@/utils/builtinTemplatePresentation';
import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getNormProfiles } from '@/api/norms';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { LoadingState } from '@/components/feedback/LoadingState';
import { useAccess } from '@/hooks/useAccess';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import { Modal } from '@/components/overlays/Modal';
import {
  useCreateMasterData,
  useDeleteMasterData,
  useDuplicateInspectionTemplate,
  useInspectionTemplates,
  useUpdateMasterData,
} from '@/hooks/useSettings';

type TemplateRow = Record<string, unknown>;

type TemplateItemDraft = {
  temp_id: string;
  id?: string;
  code: string;
  title: string;
  label: string;
  group: string;
  section_code: string;
  norm_reference: string;
  description: string;
  input_type: string;
  result_type: string;
  required: boolean;
  allow_na: boolean;
  requires_photo: boolean;
  requires_document: boolean;
  requires_comment_on_fail: boolean;
  blocks_release: boolean;
  default_status: string;
  severity_on_fail: string;
  sort_order: number;
};

type TemplateDraft = {
  id?: string;
  revision?: string;
  norm_profile_id: string;
  source: string;
  name: string;
  code: string;
  description: string;
  exc_class: string;
  norm: string;
  template_type: string;
  version: number | undefined;
  is_default: boolean;
  is_locked: boolean;
  items: TemplateItemDraft[];
};

type TemplateSummary = {
  total: number;
  standards: number;
  tenantCopies: number;
  checks: number;
  blockers: number;
  byExc: Record<string, number>;
};

const fieldStyle: CSSProperties = {
  width: '100%',
  marginTop: 8,
  padding: '10px 12px',
  borderRadius: 6,
  border: '1px solid #cbd5e1',
};
const editorGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 12,
};
const badgeRowStyle: CSSProperties = {
  display: 'flex',
  gap: 8,
  flexWrap: 'wrap',
  marginTop: 10,
};
const itemCardStyle: CSSProperties = { display: 'grid', gap: 12 };
const checkboxRowStyle: CSSProperties = {
  display: 'flex',
  gap: 16,
  flexWrap: 'wrap',
};

function rowsFromPayload(payload: unknown): TemplateRow[] {
  if (Array.isArray(payload)) return payload as TemplateRow[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.items)) return record.items as TemplateRow[];
  if (Array.isArray(record.data)) return record.data as TemplateRow[];
  if (Array.isArray(record.results)) return record.results as TemplateRow[];
  return [];
}

function asBool(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string')
    return ['1', 'true', 'yes', 'ja', 'on'].includes(value.toLowerCase());
  return Boolean(value);
}

function asNumber(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function asString(value: unknown, fallback = ''): string {
  return value === undefined || value === null ? fallback : String(value);
}

function acceptanceRule(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const rule = record.acceptance_rule_json;
  return rule && typeof rule === 'object'
    ? (rule as Record<string, unknown>)
    : {};
}

function excFromRow(row?: TemplateRow): string {
  const raw = asString(
    row?.exc_class ||
      row?.execution_class ||
      row?.profile_code ||
      row?.code ||
      '',
  ).toUpperCase();
  return raw.match(/EXC[1-4]/)?.[0] || '';
}

function codeFromTitle(title: string, index: number): string {
  const clean = title
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return clean || `ITEM_${index}`;
}

function sectionCodeFromGroup(group: string): string {
  return (
    group
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'algemeen'
  );
}

function normalizeItems(source: unknown): TemplateItemDraft[] {
  const items = Array.isArray(source) ? source : [];
  return items
    .map((item, index) => {
      const record =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>)
          : {};
      const rule = acceptanceRule(record);
      const title = asString(
        record.title ||
          record.label ||
          record.criterion_key ||
          record.name ||
          record.code ||
          t("Controlepunt {value0}", { value0: index + 1 }),
      );
      const group = asString(
        record.group || record.section_name || record.category || t("Algemeen"),
      );
      return {
        temp_id: asString(
          record.temp_id || record.id || record.code || `item-${index + 1}`,
        ),
        id: record.id ? asString(record.id) : undefined,
        code: asString(
          record.code || record.item_code || codeFromTitle(title, index + 1),
        ),
        title,
        label: asString(record.label || title),
        group,
        section_code: asString(
          record.section_code || sectionCodeFromGroup(group),
        ),
        norm_reference: asString(
          record.norm_reference || record.norm || record.norm_code || '',
        ),
        description: asString(
          record.description ||
            record.help_text ||
            record.comment ||
            record.toelichting ||
            '',
        ),
        input_type: asString(record.input_type || 'status'),
        result_type: asString(record.result_type || 'conformity'),
        required: asBool(record.required, true),
        allow_na: asBool(record.allow_na, false),
        requires_photo: asBool(
          record.requires_photo ?? rule.requires_photo,
          false,
        ),
        requires_document: asBool(
          record.requires_document ?? rule.requires_document,
          false,
        ),
        requires_comment_on_fail: asBool(
          record.requires_comment_on_fail ?? rule.requires_comment_on_fail,
          true,
        ),
        blocks_release: asBool(
          record.blocks_release ?? rule.blocks_ce_release,
          true,
        ),
        default_status: 'not_reviewed',
        severity_on_fail: asString(
          record.severity_on_fail || record.severity || 'major',
        ),
        sort_order: asNumber(record.sort_order, index + 1),
      };
    })
    .sort((a, b) => a.sort_order - b.sort_order);
}

function createItem(index = 1): TemplateItemDraft {
  return {
    temp_id: `new-${Date.now()}-${index}`,
    code: `ITEM_${index}`,
    title: '',
    label: '',
    group: t("Algemeen"),
    section_code: 'algemeen',
    norm_reference: '',
    description: '',
    input_type: 'status',
    result_type: 'conformity',
    required: true,
    allow_na: false,
    requires_photo: false,
    requires_document: false,
    requires_comment_on_fail: true,
    blocks_release: true,
    default_status: 'not_reviewed',
    severity_on_fail: 'major',
    sort_order: index,
  };
}

function draftFromRow(row?: TemplateRow): TemplateDraft {
  const exc = excFromRow(row);
  return {
    id: row?.id ? asString(row.id) : undefined,
    revision: row?.revision ? asString(row.revision) : undefined,
    norm_profile_id: asString(row?.norm_profile_id),
    source: asString(row?.source),
    name: asString(row?.name),
    code: asString(row?.code),
    description: asString(row?.description),
    exc_class: exc,
    norm: asString(row?.norm || ''),
    template_type: asString(row?.template_type || 'weld'),
    version: row
      ? Number(row.version) > 0
        ? Number(row.version)
        : undefined
      : 1,
    is_default: asBool(row?.is_default, false),
    is_locked: asBool(row?.is_locked, false),
    items: normalizeItems(row?.items_json || row?.items || []),
  };
}

function itemPayload(item: TemplateItemDraft, index: number) {
  const title =
    item.title.trim() || item.label.trim() || t("Controlepunt {value0}", { value0: index + 1 });
  const group = item.group.trim() || t("Algemeen");
  const code = item.code.trim() || codeFromTitle(title, index + 1);
  return {
    id: item.id,
    code,
    item_code: code,
    title,
    label: item.label.trim() || title,
    group,
    section_name: group,
    section_code: item.section_code.trim() || sectionCodeFromGroup(group),
    norm_reference: item.norm_reference.trim(),
    description: item.description,
    help_text: item.description,
    input_type: item.input_type,
    result_type: item.result_type,
    required: item.required,
    allow_na: item.allow_na,
    requires_photo: item.requires_photo,
    requires_document: item.requires_document,
    requires_comment_on_fail: item.requires_comment_on_fail,
    blocks_release: item.blocks_release,
    default_status: 'not_reviewed',
    default_value: 'not_reviewed',
    severity_on_fail: item.severity_on_fail,
    sort_order: index + 1,
    acceptance_rule_json: {
      requires_photo: item.requires_photo,
      requires_document: item.requires_document,
      requires_comment_on_fail: item.requires_comment_on_fail,
      blocks_ce_release: item.blocks_release,
      severity_on_fail: item.severity_on_fail,
    },
  };
}

function makeSummary(rows: TemplateRow[]): TemplateSummary {
  const summary: TemplateSummary = {
    total: 0,
    standards: 0,
    tenantCopies: 0,
    checks: 0,
    blockers: 0,
    byExc: {},
  };
  for (const row of rows) {
    const items = normalizeItems(row.items_json || row.items);
    summary.total = summary.total + 1;
    if (asBool(row.is_locked, false) || asBool(row.is_default, false))
      summary.standards = summary.standards + 1;
    if (!asBool(row.is_locked, false))
      summary.tenantCopies = summary.tenantCopies + 1;
    summary.checks = summary.checks + items.length;
    summary.blockers =
      summary.blockers + items.filter((item) => item.blocks_release).length;
    const exc = excFromRow(row);
    summary.byExc[exc] = (summary.byExc[exc] || 0) + 1;
  }
  return summary;
}

export function InspectionTemplatesManager() {
  useLanguage();
  const canWrite = useAccess('settings.write');
  const templates = useInspectionTemplates();
  const createMutation = useCreateMasterData();
  const updateMutation = useUpdateMasterData();
  const deleteMutation = useDeleteMasterData();
  const duplicateMutation = useDuplicateInspectionTemplate();

  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<TemplateDraft>(() => draftFromRow());
  const [editorOpen, setEditorOpen] = useState(false);
  const [previewRow, setPreviewRow] = useState<TemplateRow | null>(null);
  const [deleteRow, setDeleteRow] = useState<TemplateRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const profiles = useQuery({
    queryKey: ['norm-profiles'],
    queryFn: () => getNormProfiles(),
    enabled: editorOpen && canWrite && draft.source !== 'legacy_plan',
  });

  const rows = useMemo(() => rowsFromPayload(templates.data), [templates.data]);
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q));
  }, [rows, search]);
  const summary = useMemo<TemplateSummary>(() => makeSummary(rows), [rows]);

  function openCreate() {
    if (!canWrite) return;
    setMessage(null);
    setDraft(draftFromRow());
    setEditorOpen(true);
  }

  function openEdit(row: TemplateRow) {
    if (!canWrite) return;
    setMessage(null);
    if (asBool(row.is_locked, false)) {
      setMessage(
        t("Deze standaardtemplate is beveiligd. Maak een kopie om wijzigingen voor je organisatie vast te leggen."),
      );
      return;
    }
    setDraft(draftFromRow(row));
    setEditorOpen(true);
  }

  function patchItem(tempId: string, patch: Partial<TemplateItemDraft>) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.temp_id === tempId ? { ...item, ...patch } : item,
      ),
    }));
  }

  function moveItem(tempId: string, direction: -1 | 1) {
    setDraft((current) => {
      const index = current.items.findIndex((item) => item.temp_id === tempId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.items.length)
        return current;
      const items = [...current.items];
      const [item] = items.splice(index, 1);
      items.splice(nextIndex, 0, item);
      return {
        ...current,
        items: items.map((row, idx) => ({ ...row, sort_order: idx + 1 })),
      };
    });
  }

  async function duplicateTemplate(
    row: TemplateRow,
    openAfterDuplicate: boolean,
  ) {
    if (!canWrite || duplicateMutation.isPending) return;
    setMessage(null);
    try {
      const result = (await duplicateMutation.mutateAsync(
        asString(row.id),
      )) as TemplateRow;
      const refetched = await templates.refetch();
      const nextRows = rowsFromPayload(refetched.data);
      const newId = asString(result?.id || result?.template_id || '').trim();
      const newCode = asString(result?.code || '').trim();
      const copy = nextRows.find(
        (entry) => newId && asString(entry.id) === newId,
      ) ||
        nextRows.find(
          (entry) => newCode && asString(entry.code) === newCode,
        ) || { ...result, is_locked: false, is_default: false };
      if (openAfterDuplicate) {
        setDraft(
          draftFromRow({ ...copy, is_locked: false, is_default: false }),
        );
        setEditorOpen(true);
        setMessage(t("Kopie aangemaakt. Je kunt deze nu wijzigen."));
      } else {
        setMessage(t("Kopie aangemaakt voor je organisatie."));
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("Dupliceren mislukt."),
      );
    }
  }

  async function saveDraft() {
    if (!canWrite || createMutation.isPending || updateMutation.isPending)
      return;
    if (draft.is_locked) {
      setMessage(t("Deze template is read-only. Dupliceer eerst."));
      return;
    }
    if (!draft.name.trim() || !draft.code.trim()) {
      setMessage(t("Naam en code zijn verplicht."));
      return;
    }
    if (
      !draft.norm_profile_id &&
      !(draft.id && draft.source === 'legacy_plan')
    ) {
      setMessage(t("Kies het normprofiel waarop deze template is gebaseerd."));
      return;
    }
    if (
      !draft.version ||
      !Number.isInteger(draft.version) ||
      draft.version < 1
    ) {
      setMessage(t("Vul een geldig versienummer in."));
      return;
    }
    if (draft.id && !draft.revision) {
      setMessage(
        t("De opgeslagen templateversie ontbreekt. Sluit de editor en laad de template opnieuw."),
      );
      return;
    }
    if (
      !draft.items.length ||
      draft.items.some((item) => !item.title.trim() || !item.code.trim())
    ) {
      setMessage(
        t("Voeg minimaal één volledig controlepunt toe. Titel en code zijn verplicht."),
      );
      return;
    }
    if (
      new Set(draft.items.map((item) => item.code.trim().toUpperCase()))
        .size !== draft.items.length
    ) {
      setMessage(t("Ieder controlepunt moet een unieke code hebben."));
      return;
    }
    const normalizedItems = draft.items.map(itemPayload);
    const payload = {
      name: draft.name.trim(),
      norm_profile_id: draft.norm_profile_id || undefined,
      expected_revision: draft.revision,
      code: draft.code.trim(),
      description: draft.description,
      exc_class: draft.exc_class,
      execution_class: draft.exc_class,
      norm: draft.norm,
      template_type: draft.template_type || 'weld',
      version: draft.version,
      is_default: draft.is_default,
      is_locked: false,
      items_json: normalizedItems,
      items: normalizedItems,
      item_count: normalizedItems.length,
    };
    try {
      if (draft.id) {
        await updateMutation.mutateAsync({
          type: 'inspection-templates',
          id: draft.id,
          payload,
        });
        setMessage(t("Inspectietemplate bijgewerkt."));
      } else {
        await createMutation.mutateAsync({
          type: 'inspection-templates',
          payload,
        });
        setMessage(t("Inspectietemplate aangemaakt."));
      }
      await templates.refetch();
      setEditorOpen(false);
      setDraft(draftFromRow());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Opslaan mislukt."));
    }
  }

  async function removeTemplate(row: TemplateRow) {
    if (!canWrite) return;
    if (asBool(row.is_locked, false)) {
      setMessage(t("Standaardtemplates kunnen niet worden verwijderd."));
      return;
    }
    try {
      await deleteMutation.mutateAsync({
        type: 'inspection-templates',
        id: asString(row.id),
        expectedRevision: asString(row.revision),
      });
      await templates.refetch();
      setMessage(t("Inspectietemplate verwijderd."));
      setDeleteRow(null);
      if (draft.id && draft.id === row.id) setDraft(draftFromRow());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("Verwijderen mislukt."),
      );
      throw error;
    }
  }

  return (
    <div className="mobile-list-stack">
      {message ? <InlineMessage tone="neutral">{message}</InlineMessage> : null}

      <Card>
        <div className="section-title-row">
          <div>
            <h2>{t("Inspectietemplates")}</h2>
            <p className="list-subtle">{t("Gebruik een standaardtemplate of maak een kopie voor je eigen werkwijze.")}</p>
          </div>
          <Button onClick={openCreate} disabled={!canWrite}>
            <Plus size={16} />{t("Template toevoegen")}</Button>
        </div>
        <div className="toolbar-shell">
          <input
            aria-label={t("Zoek inspectietemplate")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Zoek op naam, code, EXC of controlepunt")}
            style={fieldStyle}
          />
        </div>
        {templates.isLoading ? (
          <LoadingState label={t("Inspectietemplates laden…")} />
        ) : null}
        {templates.isError ? (
          <ErrorState
            title={t("Templates niet geladen")}
            description={t("De inspectietemplates zijn tijdelijk niet beschikbaar.")}
            onRetry={() => void templates.refetch()}
          />
        ) : null}
        {!templates.isLoading && !templates.isError && !filteredRows.length ? (
          <EmptyState
            title={t("Geen templates gevonden")}
            description={t("Pas je zoekterm aan of voeg een template toe.")}
          />
        ) : null}
        {!templates.isLoading && !templates.isError && filteredRows.length ? (
          <div className="responsive-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>{t("Template")}</th>
                  <th>{t("EXC")}</th>
                  <th>{t("Versie")}</th>
                  <th>{t("Controlepunten")}</th>
                  <th>{t("Herkomst")}</th>
                  <th>{t("Acties")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const locked = asBool(row.is_locked, false);
                  const items = normalizeItems(row.items_json || row.items);
                  return (
                    <tr key={asString(row.id || row.code)}>
                      <td>
                        <button
                          className="wi-link-button"
                          onClick={() => setPreviewRow(row)}
                        >
                          {builtinTemplateText(row, "name", asString(row.name || row.code || t("Naam ontbreekt")))}
                        </button>
                        <small
                          className="list-subtle"
                          style={{ display: 'block' }}
                        >
                          {asString(row.code)}
                        </small>
                      </td>
                      <td>{excFromRow(row) || t("Onbekend")}</td>
                      <td>
                        {row.version ? t("v{value0}", { value0: String(row.version) }) : t("Onbekend")}
                      </td>
                      <td>{items.length}</td>
                      <td>
                        <Badge tone="neutral">
                          {locked ? t("Standaard") : t("Eigen template")}
                        </Badge>
                        {row.is_default ? (
                          <Badge tone="info">{t("Voorkeur")}</Badge>
                        ) : null}
                      </td>
                      <td>
                        <div className="row-actions">
                          <Button
                            variant="ghost"
                            onClick={() => setPreviewRow(row)}
                            aria-label={t("Bekijk {value0}", { value0: builtinTemplateText(row, "name", asString(row.name || row.code)) })}
                          >
                            <Eye size={16} />
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={!canWrite || duplicateMutation.isPending}
                            onClick={() => void duplicateTemplate(row, true)}
                          >
                            <Copy size={15} />{t("Kopiëren")}</Button>
                          {!locked ? (
                            <>
                              <Button
                                variant="secondary"
                                disabled={!canWrite}
                                onClick={() => openEdit(row)}
                              >
                                <Pencil size={15} />{t("Wijzigen")}</Button>
                              <Button
                                variant="ghost"
                                disabled={!canWrite}
                                onClick={() => setDeleteRow(row)}
                                aria-label={t("Verwijder {value0}", { value0: builtinTemplateText(row, "name", asString(row.name || row.code)) })}
                              >
                                <Trash2 size={15} />
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        {!templates.isLoading && !templates.isError ? (
          <p className="list-subtle">
            {summary.total}{t(" templates · ")}{summary.checks}{t(" controlepunten")}</p>
        ) : null}
      </Card>
      <Modal
        open={Boolean(previewRow)}
        onClose={() => setPreviewRow(null)}
        title={builtinTemplateText(previewRow, "name", asString(previewRow?.name || t("Template bekijken")))}
        size="large"
      >
        {previewRow ? (
          <div className="wi-stack">
            <div style={badgeRowStyle}>
              <Badge>{excFromRow(previewRow) || t("Klasse onbekend")}</Badge>
              <Badge tone="neutral">
                {previewRow.is_locked ? t("Standaardtemplate") : t("Eigen template")}
              </Badge>
            </div>
            <p>
              {builtinTemplateText(previewRow, "description", asString(
                previewRow.description ||
                  previewRow.norm ||
                  t("Er is geen toelichting toegevoegd."),
              ))}
            </p>
            <div className="wi-panel">
              <h3>{t("Inspectiepunten")}</h3>
              {normalizeItems(previewRow.items_json || previewRow.items).map(
                (item) => (
                  <section key={item.temp_id} className="wi-template-check">
                    <strong>{builtinItemText(previewRow.template_presentation, item, "label", item.title)}</strong>
                    <p className="list-subtle">
                      {builtinItemText(previewRow.template_presentation, item, 'group', item.group)} ·{' '}
                      {item.norm_reference || t("Geen normreferentie")}
                    </p>
                    <div style={badgeRowStyle}>
                      {item.required ? (
                        <Badge tone="neutral">{t("Verplicht")}</Badge>
                      ) : null}
                      {item.requires_photo ? (
                        <Badge tone="neutral">{t("Foto vereist")}</Badge>
                      ) : null}
                      {item.requires_document ? (
                        <Badge tone="neutral">{t("Document vereist")}</Badge>
                      ) : null}
                      {item.blocks_release ? (
                        <Badge tone="warning">{t("Controle voor vrijgave")}</Badge>
                      ) : null}
                    </div>
                    {item.description ? <p>{builtinItemText(previewRow.template_presentation, item, "help_text", item.description)}</p> : null}
                  </section>
                ),
              )}
            </div>
            <p className="list-subtle">{t("Een nieuwe inspectie begint met niet beoordeelde controlepunten.")}</p>
            <div className="wi-editor-footer">
              <Button variant="secondary" onClick={() => setPreviewRow(null)}>{t("Sluiten")}</Button>
              <Button
                disabled={!canWrite || duplicateMutation.isPending}
                onClick={() => {
                  void duplicateTemplate(previewRow, true);
                  setPreviewRow(null);
                }}
              >{t("Kopie maken & wijzigen")}</Button>
            </div>
          </div>
        ) : null}
      </Modal>
      <ConfirmDialog
        danger
        open={Boolean(deleteRow)}
        title={t("Template verwijderen")}
        description={t("Wil je {value0} verwijderen? Bestaande inspecties behouden hun vastgelegde versie.", { value0: asString(deleteRow?.name || t("deze template")) })}
        confirmLabel={t("Verwijderen")}
        onClose={() => setDeleteRow(null)}
        onConfirm={async () => {
          if (deleteRow) await removeTemplate(deleteRow);
        }}
      />

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={
          draft.id
            ? t("Inspectietemplate wijzigen")
            : t("Inspectietemplate toevoegen")
        }
        size="fullscreen"
      >
        <div className="mobile-unified-body wi-template-editor">
          {message ? (
            <InlineMessage tone="neutral">{message}</InlineMessage>
          ) : null}
          <Card>
            <div className="section-title-row">
              <div>
                <h3>{t("Templategegevens")}</h3>
                <p className="list-subtle" style={{ marginTop: 6 }}>{t("Geef de template een herkenbare naam en leg per controlepunt vast welk bewijs nodig is.")}</p>
              </div>
              <div className="toolbar-cluster">
                <Button
                  variant="secondary"
                  onClick={() => setEditorOpen(false)}
                >{t("Annuleren")}</Button>
                <Button
                  onClick={() => void saveDraft()}
                  disabled={
                    createMutation.isPending || updateMutation.isPending
                  }
                >
                  <Save size={16} />{t(" Opslaan")}</Button>
              </div>
            </div>
          </Card>

          {profiles.isError ? (
            <ErrorState
              title={t("Normprofielen niet geladen")}
              description={t("Probeer de normprofielen opnieuw te laden.")}
              onRetry={() => void profiles.refetch()}
            />
          ) : null}
          <div style={editorGridStyle}>
            <Card>
              {draft.id && draft.source === 'legacy_plan' ? (
                <>
                  <strong>{t("Normprofiel")}</strong>
                  <p className="list-subtle">{t("Deze bestaande template heeft eigen vastgelegde normreferenties en geen gekoppeld normprofiel.")}</p>
                </>
              ) : (
                <>
                  <label>
                    <strong>{t("Normprofiel")}</strong>
                    <select
                      value={draft.norm_profile_id}
                      disabled={profiles.isPending || Boolean(draft.id)}
                      onChange={(event) => {
                        const selected = profiles.data?.find(
                          (profile) => profile.id === event.target.value,
                        );
                        setDraft((current) => ({
                          ...current,
                          norm_profile_id: event.target.value,
                          exc_class: selected?.exc_class || '',
                        }));
                      }}
                      style={fieldStyle}
                    >
                      <option value="">{t("Kies een normprofiel")}</option>
                      {profiles.data
                        ?.filter(
                          (profile) =>
                            profile.is_active !== false ||
                            profile.id === draft.norm_profile_id,
                        )
                        .map((profile) => (
                          <option key={profile.id} value={profile.id}>
                            {profile.name || profile.code}
                          </option>
                        ))}
                    </select>
                  </label>
                  {draft.id ? (
                    <p className="list-subtle">{t("Een bestaande template behoudt het normprofiel van de bron.")}</p>
                  ) : null}
                </>
              )}
            </Card>
            <Card>
              <label>
                <strong>{t("Naam")}</strong>
                <input
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Code")}</strong>
                <input
                  value={draft.code}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      code: event.target.value,
                    }))
                  }
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Executieklasse")}</strong>
                <select
                  value={draft.exc_class}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      exc_class: event.target.value,
                    }))
                  }
                  style={fieldStyle}
                >
                  <option value="">{t("Niet vastgelegd")}</option>
                  <option value="EXC1">{t("EXC1")}</option>
                  <option value="EXC2">{t("EXC2")}</option>
                  <option value="EXC3">{t("EXC3")}</option>
                  <option value="EXC4">{t("EXC4")}</option>
                </select>
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Normkader")}</strong>
                <input
                  value={draft.norm}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      norm: event.target.value,
                    }))
                  }
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Soort template")}</strong>
                <input
                  value={draft.template_type}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      template_type: event.target.value,
                    }))
                  }
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Versie")}</strong>
                <input
                  type="number"
                  min={1}
                  value={draft.version ?? ''}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      version: event.target.value
                        ? Number(event.target.value)
                        : undefined,
                    }))
                  }
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label>
                <strong>{t("Omschrijving")}</strong>
                <textarea
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  rows={4}
                  style={fieldStyle}
                />
              </label>
            </Card>
            <Card>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 16,
                }}
              >
                <input
                  type="checkbox"
                  checked={draft.is_default}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      is_default: event.target.checked,
                    }))
                  }
                />{' '}
                <strong>{t("Voorkeurstemplate voor mijn organisatie")}</strong>
              </label>
            </Card>
          </div>

          <Card>
            <div className="section-title-row">
              <div>
                <h3>{t("Controlepunten")}</h3>
                <p className="list-subtle" style={{ marginTop: 6 }}>{t("Leg vast wat beoordeeld wordt en wat nodig is voor vrijgave.")}</p>
              </div>
              <Button
                variant="secondary"
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    items: [
                      ...current.items,
                      createItem(current.items.length + 1),
                    ],
                  }))
                }
              >
                <Plus size={16} />{t(" Controlepunt toevoegen")}</Button>
            </div>
            <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
              {draft.items.map((item, index) => (
                <div
                  key={item.temp_id}
                  className="list-row"
                  style={itemCardStyle}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <strong>{t("Controlepunt {value0}", { value0: index + 1 })}</strong>
                    <div className="toolbar-cluster">
                      <Button
                        variant="secondary"
                        onClick={() => moveItem(item.temp_id, -1)}
                        disabled={index === 0}
                      >
                        <ChevronUp size={16} />{t(" Omhoog")}</Button>
                      <Button
                        variant="secondary"
                        onClick={() => moveItem(item.temp_id, 1)}
                        disabled={index === draft.items.length - 1}
                      >
                        <ChevronDown size={16} />{t(" Omlaag")}</Button>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            items: current.items
                              .filter((entry) => entry.temp_id !== item.temp_id)
                              .map((entry, idx) => ({
                                ...entry,
                                sort_order: idx + 1,
                              })),
                          }))
                        }
                      >
                        <Trash2 size={16} />{t(" Verwijderen")}</Button>
                    </div>
                  </div>
                  <div style={editorGridStyle}>
                    <label>
                      <strong>{t("Code")}</strong>
                      <input
                        value={item.code}
                        onChange={(event) =>
                          patchItem(item.temp_id, { code: event.target.value })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Titel")}</strong>
                      <input
                        value={item.title}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            title: event.target.value,
                            label: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Label")}</strong>
                      <input
                        value={item.label}
                        onChange={(event) =>
                          patchItem(item.temp_id, { label: event.target.value })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Sectie / groep")}</strong>
                      <input
                        value={item.group}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            group: event.target.value,
                            section_code: sectionCodeFromGroup(
                              event.target.value,
                            ),
                          })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Sectiecode")}</strong>
                      <input
                        value={item.section_code}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            section_code: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Normreferentie")}</strong>
                      <input
                        value={item.norm_reference}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            norm_reference: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Soort invoer")}</strong>
                      <select
                        value={item.input_type}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            input_type: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      >
                        <option value="status">{t("Beoordeling")}</option>
                        <option value="text">{t("Tekst")}</option>
                        <option value="number">{t("Getal")}</option>
                        <option value="date">{t("Datum")}</option>
                        <option value="select">{t("Keuze")}</option>
                      </select>
                    </label>
                    <label>
                      <strong>{t("Soort resultaat")}</strong>
                      <select
                        value={item.result_type}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            result_type: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      >
                        <option value="conformity">{t("Conformiteit")}</option>
                        <option value="measurement">{t("Meting")}</option>
                        <option value="document">{t("Document")}</option>
                        <option value="photo">{t("Foto")}</option>
                      </select>
                    </label>
                    <label>
                      <strong>{t("Start van de inspectie")}</strong>
                      <input
                        value="Niet beoordeeld"
                        readOnly
                        style={fieldStyle}
                      />
                    </label>
                    <label>
                      <strong>{t("Ernst bij afwijking")}</strong>
                      <select
                        value={item.severity_on_fail}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            severity_on_fail: event.target.value,
                          })
                        }
                        style={fieldStyle}
                      >
                        <option value="minor">{t("Licht")}</option>
                        <option value="major">{t("Ernstig")}</option>
                        <option value="critical">{t("Kritiek")}</option>
                      </select>
                    </label>
                  </div>
                  <div style={checkboxRowStyle}>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.required}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            required: event.target.checked,
                          })
                        }
                      />{' '}{t("Verplicht")}</label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.allow_na}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            allow_na: event.target.checked,
                          })
                        }
                      />{' '}{t("N.v.t. toegestaan")}</label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.requires_photo}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            requires_photo: event.target.checked,
                          })
                        }
                      />{' '}{t("Foto vereist")}</label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.requires_document}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            requires_document: event.target.checked,
                          })
                        }
                      />{' '}{t("Document vereist")}</label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.requires_comment_on_fail}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            requires_comment_on_fail: event.target.checked,
                          })
                        }
                      />{' '}{t("Commentaar bij afkeur")}</label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.blocks_release}
                        onChange={(event) =>
                          patchItem(item.temp_id, {
                            blocks_release: event.target.checked,
                          })
                        }
                      />{' '}{t("Vereist voor vrijgave")}</label>
                  </div>
                  <label>
                    <strong>{t("Toelichting / helptekst")}</strong>
                    <textarea
                      value={item.description}
                      onChange={(event) =>
                        patchItem(item.temp_id, {
                          description: event.target.value,
                        })
                      }
                      rows={3}
                      style={fieldStyle}
                    />
                  </label>
                </div>
              ))}
              {!draft.items.length ? (
                <EmptyState
                  title={t("Nog geen controlepunten")}
                  description={t("Voeg minimaal één controlepunt toe voor een bruikbare inspectietemplate.")}
                />
              ) : null}
            </div>
          </Card>
        </div>
      </Modal>
    </div>
  );
}

export default InspectionTemplatesManager;
