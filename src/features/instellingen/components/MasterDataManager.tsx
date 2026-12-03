import { getLocale } from '@/i18n/language';
import { t, useLanguage } from '@/i18n';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type ColumnDef } from '@/components/datatable/DataTable';
import { Modal } from '@/components/modal/Modal';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import {
  useCreateMasterData,
  useDeleteMasterData,
  useUpdateMasterData,
} from '@/hooks/useSettings';
import { useUiStore } from '@/app/store/ui-store';
import { useAccess } from '@/hooks/useAccess';
import { exportStyledXlsx, type XlsxColumn } from '@/lib/xlsxExport';
import {
  EntityUploadError,
  deleteEntityDocument,
  downloadEntityDocument,
  listEntityDocuments,
  uploadEntityDocuments,
  type EntityDocument,
  type EntityDocumentScope,
} from '@/api/entityDocuments';

export type MasterDataType =
  | 'wps'
  | 'materials'
  | 'welders'
  | 'weld-coordinators'
  | 'inspection-templates';
type PreviewState = { url: string; mimeType: string; filename: string } | null;
type MasterDataRow = Record<string, unknown>;
type ImportAction = 'create' | 'update' | 'skip' | 'error';
type WelderImportPreviewItem = {
  rowNumber: number;
  action: ImportAction;
  reason: string;
  payload: MasterDataRow;
  existingId?: string | number;
};
type WelderImportPreview = {
  filename: string;
  items: WelderImportPreviewItem[];
  created: number;
  updated: number;
  skipped: number;
  errors: number;
};

const WELDER_KEYS = [
  'certificate_no',
  'process',
  'type_of_weld',
  'base_metal',
  'filler_material',
  'welding_position',
  'range_material_thickness',
  'range_outside_pipe_diameter',
  'name',
  'valid_until',
  'notes',
];
const LABEL_MAP: Record<string, string> = {
  get code() { return t("Code"); },
  get name() { return t("Naam"); },
  get title() { return t("Naam / titel"); },
  get kind() { return t("Type"); },
  get description() { return t("Omschrijving"); },
  get status() { return t("Status"); },
  get process() { return t("Lasproces"); },
  get welding_method() { return t("Lasmethode"); },
  get qualification() { return t("Kwalificatie"); },
  get material_group() { return t("Materiaalgroep"); },
  get thickness_range() { return t("Diktebereik"); },
  get welding_position() { return t("Lasposities"); },
  certificate_no: 'Certificaatnummer (ISO 9606-1)',
  get type_of_weld() { return t("Lastype"); },
  get base_metal() { return t("Basismateriaal"); },
  get filler_material() { return t("Toevoegmateriaal"); },
  get range_material_thickness() { return t("Diktebereik"); },
  get range_outside_pipe_diameter() { return t("Buisdiameterbereik"); },
  get valid_until() { return t("Geldig tot"); },
  get document_no() { return t("Documentnummer"); },
  get norm() { return t("Norm"); },
  get level() { return t("Niveau"); },
  get email() { return t("E-mail"); },
  get notes() { return t("Opmerkingen"); },
  get exc_class() { return t("Executieklasse"); },
  get is_active() { return t("Actief"); },
  get is_default() { return t("Standaard"); },
  get version() { return t("Versie"); },
  get items_json() { return t("Inspectiepunten"); },
};
const WELDER_IMPORT_HEADERS: Record<string, string> = {
  id: 'id',
  code: 'certificate_no',
  certificate_no: 'certificate_no',
  certificate_no_9606_1: 'certificate_no',
  certificate_no_96061: 'certificate_no',
  certificate_number: 'certificate_no',
  certificaatnummer: 'certificate_no',
  cert_no: 'certificate_no',
  certificate: 'certificate_no',
  '9606_1': 'certificate_no',
  welder: 'name',
  lasser: 'name',
  name: 'name',
  naam: 'name',
  process: 'process',
  proces: 'process',
  welding_process: 'process',
  lasproces: 'process',
  type_of_weld: 'type_of_weld',
  type_las: 'type_of_weld',
  weld_type: 'type_of_weld',
  base_metal: 'base_metal',
  base_material: 'base_metal',
  basismateriaal: 'base_metal',
  filler_material: 'filler_material',
  toevoegmateriaal: 'filler_material',
  welding_positions: 'welding_position',
  welding_position: 'welding_position',
  lasposities: 'welding_position',
  laspositie: 'welding_position',
  positions: 'welding_position',
  material_group: 'filler_material',
  materiaalgroep: 'filler_material',
  thickness_range: 'range_material_thickness',
  diktebereik: 'range_material_thickness',
  range_material_thickness: 'range_material_thickness',
  materiaaldiktebereik: 'range_material_thickness',
  range_outside_pipe_diameter: 'range_outside_pipe_diameter',
  pipe_diameter_range: 'range_outside_pipe_diameter',
  diameterbereik: 'range_outside_pipe_diameter',
  buisdiameterbereik: 'range_outside_pipe_diameter',
  valid_until: 'valid_until',
  valid_untill: 'valid_until',
  geldig_tot: 'valid_until',
  vervaldatum: 'valid_until',
  notes: 'notes',
  opmerkingen: 'notes',
};
function documentScopeFor(type: MasterDataType): EntityDocumentScope | null {
  if (type === 'welders') return 'welder';
  if (type === 'wps') return 'wps';
  if (type === 'materials') return 'material';
  if (type === 'weld-coordinators') return 'weld-coordinator';
  return null;
}
function documentKindFor(type: MasterDataType) {
  return type === 'welders' || type === 'weld-coordinators'
    ? 'certificate'
    : 'document';
}
function pickEditableKeys(rows: MasterDataRow[], type: MasterDataType) {
  if (type === 'inspection-templates')
    return ['name', 'exc_class', 'version', 'is_default', 'items_json'];
  if (type === 'welders') return WELDER_KEYS;
  if (type === 'weld-coordinators')
    return [
      'code',
      'name',
      'email',
      'level',
      'process',
      'qualification',
      'certificate_no',
      'notes',
    ];
  if (type === 'wps')
    return [
      'kind',
      'code',
      'title',
      'document_no',
      'version',
      'process',
      'welding_method',
      'material_group',
      'thickness_range',
      'welding_position',
      'norm',
      'status',
      'notes',
    ];
  return [
    'code',
    'name',
    ...(rows.some((row) => 'description' in row) ? ['description'] : []),
    'is_active',
  ];
}
function readValue(row: MasterDataRow, key: string): unknown {
  if (key === 'certificate_no') return row.certificate_no ?? row.code;
  if (key === 'process') return row.process ?? row.welding_process;
  if (key === 'welding_position') return row.welding_position ?? row.position;
  if (key === 'range_material_thickness')
    return row.range_material_thickness ?? row.thickness_range;
  if (key === 'range_outside_pipe_diameter')
    return row.range_outside_pipe_diameter ?? row.diameter_range;
  if (key === 'name') return row.name ?? row.full_name ?? row.display_name;
  if (key === 'valid_until')
    return row.valid_until ?? row.qualification_expiry ?? row.expiry_date;
  return row[key];
}
function displayValue(row: MasterDataRow, key: string): string {
  const value = readValue(row, key);
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'is_active')
    return value === true || value === 'true' ? t("Actief") : t("Inactief");
  return String(value);
}
function exportCell(row: MasterDataRow, key: string): string {
  const value = readValue(row, key);
  if (value === null || value === undefined) return '';
  return String(value);
}
function normalizeText(value: unknown) {
  return String(value || '').trim();
}
function normalizeKey(value: unknown) {
  return normalizeText(value).toLowerCase();
}
function defaultDraft(
  type: MasterDataType,
  rows: MasterDataRow[],
): MasterDataRow {
  const draft: MasterDataRow = Object.fromEntries(
    pickEditableKeys(rows, type).map((key) => [key, '']),
  );
  if (type === 'inspection-templates') {
    draft.exc_class = 'EXC2';
    draft.version = 1;
    draft.is_default = false;
    draft.items_json = JSON.stringify(
      [
        {
          code: 'VISUAL_BASE',
          title: t("Visuele controle"),
          group: 'algemeen',
          required: true,
          default_status: 'not_reviewed',
          sort_order: 1,
        },
      ],
      null,
      2,
    );
  }
  if (type === 'wps') {
    draft.kind = 'WPS';
    draft.status = 'actief';
  }
  if (type === 'materials') draft.is_active = true;
  if (type === 'weld-coordinators') draft.level = 'IWT';
  return draft;
}
function normalizeDraft(
  type: MasterDataType,
  draft: MasterDataRow,
): MasterDataRow {
  if (type === 'inspection-templates')
    return {
      name: String(draft.name || ''),
      exc_class: String(draft.exc_class || 'EXC2'),
      version: Number(draft.version || 1),
      is_default: Boolean(draft.is_default),
      items_json:
        typeof draft.items_json === 'string'
          ? JSON.parse(draft.items_json || '[]')
          : draft.items_json,
    };
  const normalized: MasterDataRow = {};
  Object.entries(draft).forEach(([key, value]) => {
    normalized[key] = typeof value === 'string' ? value.trim() : value;
  });
  if ('is_active' in normalized)
    normalized.is_active =
      normalized.is_active === true || normalized.is_active === 'true';
  if (type === 'wps' && normalized.kind === 'WPQ') normalized.kind = 'WPQR';
  if (type === 'welders' && !normalized.code && normalized.certificate_no)
    normalized.code = normalized.certificate_no;
  return normalized;
}
function downloadBlob(filename: string, blob: Blob) {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.URL.revokeObjectURL(url);
}
function extractId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const direct = (result as MasterDataRow).id;
  if (direct) return String(direct);
  const data = (result as MasterDataRow).data;
  if (data && typeof data === 'object' && (data as MasterDataRow).id)
    return String((data as MasterDataRow).id);
  return null;
}
function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function normalizeImportHeader(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[.:()]/g, '')
    .replace(/\s+/g, '_')
    .replace(/-/g, '_');
}
function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const header = source.split(/\r?\n/, 1)[0] || '';
  const delimiter = header.includes('\t')
    ? '\t'
    : header.includes(';')
      ? ';'
      : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (quoted)
    throw new Error(
      t("Een aangehaald veld in het importbestand is niet afgesloten."),
    );
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
function importDate(input: string): string | null {
  const parts =
    input.match(/^(\d{4})-(\d{2})-(\d{2})$/) ||
    input.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (!parts) return null;
  const [year, month, day] =
    parts[1].length === 4
      ? [Number(parts[1]), Number(parts[2]), Number(parts[3])]
      : [Number(parts[3]), Number(parts[2]), Number(parts[1])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseHtmlRows(text: string): string[][] {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  return Array.from(doc.querySelectorAll('tr'))
    .map((row) =>
      Array.from(row.querySelectorAll('th,td')).map((cell) =>
        String(cell.textContent || '').trim(),
      ),
    )
    .filter((line) => line.some(Boolean));
}
export function parseImportRows(text: string): MasterDataRow[] {
  const table = /<table|<tr|<html/i.test(text)
    ? parseHtmlRows(text)
    : parseDelimited(text);
  let headerIndex = -1;
  let headerMap: Record<number, string> = {};
  table.some((line, index) => {
    const candidate: Record<number, string> = {};
    line.forEach((header, columnIndex) => {
      const key = WELDER_IMPORT_HEADERS[normalizeImportHeader(header)];
      if (key) candidate[columnIndex] = key;
    });
    if (
      Object.values(candidate).includes('name') ||
      Object.keys(candidate).length >= 2
    ) {
      headerIndex = index;
      headerMap = candidate;
      return true;
    }
    return false;
  });
  if (headerIndex < 0)
    throw new Error(
      t("Geen geldige kolomkoppen gevonden. Gebruik minimaal Certificaatnummer, Lasser, Lasproces en Geldig tot."),
    );
  return table
    .slice(headerIndex + 1)
    .map((line) => {
      const item: MasterDataRow = {};
      Object.entries(headerMap).forEach(([columnIndex, key]) => {
        const value = line[Number(columnIndex)]?.trim();
        if (value) item[key] = value;
      });
      if (!item.code && item.certificate_no) item.code = item.certificate_no;
      return item;
    })
    .filter((item) => Object.values(item).some(Boolean));
}
function indexRows(
  rows: MasterDataRow[],
  selector: (row: MasterDataRow) => unknown,
): Map<string, MasterDataRow> {
  const map = new Map<string, MasterDataRow>();
  rows.forEach((row) => {
    const key = normalizeKey(selector(row));
    if (key) map.set(key, row);
  });
  return map;
}
export function buildWelderImportPreview(
  filename: string,
  importedRows: MasterDataRow[],
  existingRows: MasterDataRow[],
): WelderImportPreview {
  const existingById = indexRows(existingRows, (row) => row.id);
  const existingByCode = indexRows(
    existingRows,
    (row) => row.code || row.certificate_no,
  );
  const seenCertificates = new Map<string, number>();
  const seenNamesWithoutCertificate = new Map<string, number>();
  const items = importedRows.map((raw, index): WelderImportPreviewItem => {
    const payload = normalizeDraft('welders', raw);
    const certificate = normalizeText(payload.certificate_no || payload.code);
    const name = normalizeText(payload.name);
    const validUntil = normalizeText(payload.valid_until);
    const process = normalizeText(payload.process);
    const rowNumber = index + 1;
    const errors: string[] = [];
    if (!certificate) errors.push(t("Certificaatnummer ontbreekt"));
    if (!name) errors.push(t("Naam van de lasser ontbreekt"));
    if (!validUntil) errors.push(t("Geldig-tot-datum ontbreekt"));
    else {
      const date = importDate(validUntil);
      if (!date)
        errors.push(
          t("Geldig-tot-datum is ongeldig; gebruik JJJJ-MM-DD of DD-MM-JJJJ"),
        );
      else payload.valid_until = date;
    }
    if (!process) errors.push(t("Lasproces ontbreekt"));
    const certificateKey = normalizeKey(certificate);
    const nameKey = normalizeKey(name);
    if (certificateKey && seenCertificates.has(certificateKey))
      errors.push(
        t("Dubbel certificaat in importbestand: ook regel {value0}", { value0: seenCertificates.get(certificateKey) }),
      );
    if (certificateKey) seenCertificates.set(certificateKey, rowNumber);
    if (!certificateKey && nameKey && seenNamesWithoutCertificate.has(nameKey))
      errors.push(
        t("Dubbele lasser zonder certificaatnummer: ook regel {value0}", { value0: seenNamesWithoutCertificate.get(nameKey) }),
      );
    if (!certificateKey && nameKey)
      seenNamesWithoutCertificate.set(nameKey, rowNumber);
    if (errors.length)
      return { rowNumber, action: 'error', reason: errors.join(', '), payload };
    const existing = payload.id
      ? existingById.get(normalizeKey(payload.id))
      : existingByCode.get(certificateKey);
    const existingId = existing ? existing.id : undefined;
    if (existingId !== undefined && existingId !== null && existingId !== '')
      return {
        rowNumber,
        action: 'update',
        reason: t("Bestaand record met hetzelfde certificaatnummer"),
        payload,
        existingId: existingId as string | number,
      };
    return { rowNumber, action: 'create', reason: t("Nieuw record"), payload };
  });
  return {
    filename,
    items,
    created: items.filter((item) => item.action === 'create').length,
    updated: items.filter((item) => item.action === 'update').length,
    skipped: items.filter((item) => item.action === 'skip').length,
    errors: items.filter((item) => item.action === 'error').length,
  };
}

export function MasterDataManager({
  title,
  type,
  rows,
  isLoading,
  isError,
  refetch,
}: {
  title: string;
  type: MasterDataType;
  rows: MasterDataRow[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}) {
  useLanguage();
  const canWrite = useAccess('settings.write');
  const createMutation = useCreateMasterData();
  const updateMutation = useUpdateMasterData();
  const deleteMutation = useDeleteMasterData();
  const pushNotification = useUiStore((state) => state.pushNotification);
  const welderImportRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleteRow, setDeleteRow] = useState<MasterDataRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [draft, setDraft] = useState<MasterDataRow>(() =>
    defaultDraft(type, rows),
  );
  const [importPreview, setImportPreview] =
    useState<WelderImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [docRows, setDocRows] = useState<EntityDocument[]>([]);
  const [docError, setDocError] = useState<string | null>(null);
  const [documentToDelete, setDocumentToDelete] =
    useState<EntityDocument | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docUploading, setDocUploading] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<PreviewState>(null);
  const scope = documentScopeFor(type);
  const documentLabel =
    type === 'welders' || type === 'weld-coordinators'
      ? t("Certificaten")
      : t("Documenten");
  useEffect(
    () => () => {
      if (preview?.url) window.URL.revokeObjectURL(preview.url);
    },
    [preview?.url],
  );
  const filteredRows = useMemo<MasterDataRow[]>(
    () =>
      rows.filter((row) =>
        JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
      ),
    [rows, search],
  );
  const editableKeys = useMemo(
    () => pickEditableKeys(rows, type),
    [rows, type],
  );
  const visibleKeys = useMemo(() => {
    const preferred = editableKeys.filter(
      (key) => !['notes', 'items_json'].includes(key),
    );
    if (type === 'welders')
      return [
        'name',
        'certificate_no',
        'process',
        'welding_position',
        'valid_until',
      ];
    const available = preferred.filter((key) =>
      filteredRows.some(
        (row) => row[key] !== undefined && row[key] !== null && row[key] !== '',
      ),
    );
    return (available.length ? available : preferred).slice(0, 6);
  }, [editableKeys, filteredRows, type]);
  async function refreshDocuments(entityId: string) {
    if (!scope || !entityId) return;
    setDocLoading(true);
    setDocError(null);
    try {
      setDocRows(
        (await listEntityDocuments(scope, entityId, documentKindFor(type))) ||
          [],
      );
    } catch (error) {
      setDocError(
        error instanceof Error
          ? error.message
          : t("{value0} laden mislukt.", { value0: documentLabel }),
      );
    } finally {
      setDocLoading(false);
    }
  }
  const openCreate = () => {
    setMessage(null);
    setDocError(null);
    setEditingId(null);
    setDraft(defaultDraft(type, rows));
    setPendingFiles([]);
    setDocRows([]);
    setPreview(null);
    setEditorOpen(true);
  };
  const openEdit = (row: MasterDataRow) => {
    setMessage(null);
    setDocError(null);
    const rowId = String(row.id || 'new');
    setEditingId(rowId);
    const nextDraft = Object.fromEntries(
      editableKeys.map((key) => [key, exportCell(row, key)]),
    ) as MasterDataRow;
    if (type === 'inspection-templates')
      nextDraft.items_json = JSON.stringify(row.items_json || [], null, 2);
    setDraft(nextDraft);
    setPendingFiles([]);
    setDocRows([]);
    setPreview(null);
    setEditorOpen(true);
    if (scope && rowId !== 'new') void refreshDocuments(rowId);
  };
  async function uploadFilesForEntity(
    entityId: string,
    files: File[] | FileList,
  ) {
    if (!scope || files.length === 0) return true;
    if (!canWrite) return false;
    setDocUploading(true);
    setMessage(null);
    try {
      await uploadEntityDocuments(
        scope,
        entityId,
        files,
        documentKindFor(type),
      );
      setPendingFiles([]);
      await refreshDocuments(entityId);
      setMessage(t("{value0} toegevoegd.", { value0: documentLabel }));
      return true;
    } catch (error) {
      setPendingFiles(
        error instanceof EntityUploadError
          ? error.remainingFiles
          : Array.from(files),
      );
      setMessage(
        error instanceof Error
          ? error.message
          : t("Upload mislukt. Probeer opnieuw."),
      );
      await refreshDocuments(entityId);
      return false;
    } finally {
      setDocUploading(false);
    }
  }

  async function handleExistingUpload(event: ChangeEvent<HTMLInputElement>) {
    if (!editingId || editingId === 'new' || !event.target.files?.length)
      return;
    await uploadFilesForEntity(String(editingId), event.target.files);
    event.target.value = '';
  }
  function handlePendingUpload(event: ChangeEvent<HTMLInputElement>) {
    if (!event.target.files?.length) return;
    const files = Array.from(event.target.files || []);
    setPendingFiles((current) => [...current, ...files]);
    const firstImage = files.find((file) => file.type.startsWith('image/'));
    if (firstImage) {
      if (preview?.url) window.URL.revokeObjectURL(preview.url);
      setPreview({
        url: window.URL.createObjectURL(firstImage),
        mimeType: firstImage.type,
        filename: firstImage.name,
      });
    }
    event.target.value = '';
  }
  async function handleDocumentDownload(document: EntityDocument) {
    try {
      downloadBlob(
        document.filename || 'document.bin',
        await downloadEntityDocument(String(document.id)),
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Download mislukt."));
    }
  }
  async function handleDocumentPreview(document: EntityDocument) {
    try {
      const blob = await downloadEntityDocument(String(document.id));
      if (preview?.url) window.URL.revokeObjectURL(preview.url);
      setPreview({
        url: window.URL.createObjectURL(blob),
        mimeType: document.mime_type || blob.type || 'application/octet-stream',
        filename: document.filename || 'document',
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Preview mislukt."));
    }
  }
  async function handleDocumentDelete(document: EntityDocument) {
    try {
      await deleteEntityDocument(String(document.id));
      setDocRows((current) =>
        current.filter((item) => String(item.id) !== String(document.id)),
      );
      setMessage(t("{value0} verwijderd.", { value0: documentLabel }));
      setDocumentToDelete(null);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("Verwijderen mislukt."),
      );
      throw error;
    }
  }
  async function exportWelders() {
    const columns: Array<XlsxColumn<MasterDataRow>> = [
      {
        key: 'certificate_no',
        header: t("Certificate No. (9606-1)"),
        width: 28,
        value: (row) => exportCell(row, 'certificate_no'),
      },
      {
        key: 'process',
        header: t("Welding process"),
        width: 18,
        value: (row) => exportCell(row, 'process'),
      },
      {
        key: 'type_of_weld',
        header: t("Type of weld"),
        width: 16,
        value: (row) => exportCell(row, 'type_of_weld'),
      },
      {
        key: 'base_metal',
        header: t("Base metal"),
        width: 14,
        value: (row) => exportCell(row, 'base_metal'),
      },
      {
        key: 'filler_material',
        header: t("Filler material"),
        width: 18,
        value: (row) => exportCell(row, 'filler_material'),
      },
      {
        key: 'welding_position',
        header: t("Welding positions"),
        width: 20,
        value: (row) => exportCell(row, 'welding_position'),
      },
      {
        key: 'range_material_thickness',
        header: t("Range material thickness"),
        width: 24,
        value: (row) => exportCell(row, 'range_material_thickness'),
      },
      {
        key: 'range_outside_pipe_diameter',
        header: t("Range outside pipe diameter"),
        width: 26,
        value: (row) => exportCell(row, 'range_outside_pipe_diameter'),
      },
      {
        key: 'name',
        header: t("Lasser"),
        width: 24,
        value: (row) => exportCell(row, 'name'),
      },
      {
        key: 'valid_until',
        header: t("Geldig tot"),
        width: 16,
        value: (row) => exportCell(row, 'valid_until'),
      },
    ];
    await exportStyledXlsx({
      filename: `WeldInspect-Pro-Welding-Qualification-Summary-${todayStamp()}.xls`,
      sheetName: t("Welding Qualification"),
      title: t("WeldInspect Pro — Summary of Welding Qualification"),
      subtitle: t("Lasserscertificeringsoverzicht · {value0} · {value1} lassers", { value0: new Date().toLocaleString(getLocale()), value1: filteredRows.length }),
      summary: [
        {
          label: t("Aantal lassers"),
          value: filteredRows.length,
          type: 'integer',
        },
      ],
      columns,
      rows: filteredRows,
    });
  }
  async function importWelders(file: File | undefined) {
    if (!file || !canWrite) return;
    try {
      const importedRows = parseImportRows(await file.text());
      const nextPreview = buildWelderImportPreview(
        file.name,
        importedRows,
        rows,
      );
      setImportPreview(nextPreview);
      setMessage(
        nextPreview.errors
          ? t("Import gecontroleerd: {value0} fout(en). Los deze op voordat je definitief importeert.", { value0: nextPreview.errors })
          : t("Import gecontroleerd. Controleer de preview en klik daarna op Definitief importeren."),
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : t("Welders import controleren mislukt."),
      );
      pushNotification({
        title: t("Welders import controleren mislukt"),
        description: error instanceof Error ? error.message : t("Onbekende fout"),
        tone: 'error',
      });
    } finally {
      if (welderImportRef.current) welderImportRef.current.value = '';
    }
  }
  async function confirmWelderImport() {
    if (!importPreview || importPreview.errors > 0 || importing || !canWrite)
      return;
    setImporting(true);
    const completed = new Set<number>();
    try {
      for (const item of importPreview.items.filter(
        (item) => item.action === 'create' || item.action === 'update',
      )) {
        if (item.action === 'update' && item.existingId)
          await updateMutation.mutateAsync({
            type: 'welders',
            id: item.existingId,
            payload: item.payload,
          });
        else
          await createMutation.mutateAsync({
            type: 'welders',
            payload: item.payload,
          });
        completed.add(item.rowNumber);
      }
      setMessage(
        t("{value0} lassers verwerkt. {value1} regels overgeslagen.", { value0: completed.size, value1: importPreview.skipped }),
      );
      pushNotification({
        title: t("Lassers geïmporteerd"),
        description: t("{value0} regels opgeslagen.", { value0: completed.size }),
        tone: 'success',
      });
      setImportPreview(null);
    } catch (error) {
      // Successfully acknowledged rows are removed from the retry set.
      setImportPreview((current) => {
        if (!current) return current;
        const items = current.items.map((item) =>
          completed.has(item.rowNumber)
            ? { ...item, action: 'skip' as const, reason: t("Al opgeslagen") }
            : item,
        );
        return {
          ...current,
          items,
          created: items.filter((item) => item.action === 'create').length,
          updated: items.filter((item) => item.action === 'update').length,
          skipped: items.filter((item) => item.action === 'skip').length,
        };
      });
      setMessage(
        t("Import onderbroken na {value0} opgeslagen regels. {value1}", { value0: completed.size, value1: error instanceof Error ? error.message : t("Probeer de resterende regels opnieuw.") }),
      );
    } finally {
      setImporting(false);
      refetch();
    }
  }

  const saveRow = async () => {
    if (
      !canWrite ||
      createMutation.isPending ||
      updateMutation.isPending ||
      docUploading
    )
      return;
    setMessage(null);
    try {
      const payload = normalizeDraft(type, draft);
      if (
        !String(
          payload.name ||
            payload.code ||
            payload.title ||
            payload.certificate_no ||
            '',
        ).trim()
      )
        throw new Error(t("Vul een naam, code of certificaatnummer in."));
      let savedId = editingId && editingId !== 'new' ? String(editingId) : null;
      if (savedId)
        await updateMutation.mutateAsync({ type, id: savedId, payload });
      else {
        savedId = extractId(
          await createMutation.mutateAsync({ type, payload }),
        );
        if (!savedId)
          throw new Error(
            t("De server gaf geen recordnummer terug. Controleer de lijst voordat je opnieuw opslaat."),
          );
        setEditingId(savedId);
      }
      refetch();
      if (
        scope &&
        pendingFiles.length &&
        !(await uploadFilesForEntity(savedId, pendingFiles))
      )
        return;
      setMessage(t("{value0} opgeslagen.", { value0: title }));
      pushNotification({
        title: t("{value0} opgeslagen", { value0: title }),
        description: t("Je wijzigingen zijn opgeslagen."),
        tone: 'success',
      });
      setEditorOpen(false);
      setEditingId(null);
      setDraft(defaultDraft(type, rows));
      setPendingFiles([]);
      setDocRows([]);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : t("Opslaan mislukt. Je wijzigingen blijven staan."),
      );
    }
  };

  const removeRow = async () => {
    if (!deleteRow?.id || !canWrite) return;
    try {
      await deleteMutation.mutateAsync({
        type,
        id: deleteRow.id as string | number,
      });
      setMessage(t("{value0} verwijderd.", { value0: title }));
      pushNotification({
        title: t("{value0} verwijderd", { value0: title }),
        description: t("Verwijderd."),
        tone: 'success',
      });
      setDeleteRow(null);
      refetch();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("Verwijderen mislukt."),
      );
      pushNotification({
        title: t("{value0} verwijderen mislukt", { value0: title }),
        description: error instanceof Error ? error.message : t("Onbekende fout"),
        tone: 'error',
      });
      throw error;
    }
  };
  const columns: ColumnDef<MasterDataRow>[] = [
    ...visibleKeys.map((key) => ({
      key,
      header: LABEL_MAP[key] || key,
      sortable: true,
      cell: (row: MasterDataRow) => displayValue(row, key),
    })),
    {
      key: 'actions',
      header: t("Acties"),
      cell: (row) => (
        <div className="row-actions">
          <Button
            variant="secondary"
            disabled={!canWrite}
            onClick={() => openEdit(row)}
          >{t("Wijzigen")}</Button>
          {scope ? (
            <Button variant="secondary" onClick={() => openEdit(row)}>
              <Upload size={16} /> {documentLabel}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            disabled={!canWrite}
            onClick={() => setDeleteRow(row)}
          >
            <Trash2 size={16} />{t(" Verwijderen")}</Button>
        </div>
      ),
    },
  ];
  const previewColumns: ColumnDef<WelderImportPreviewItem>[] = [
    {
      key: 'rowNumber',
      header: t("Regel"),
      cell: (item) => String(item.rowNumber),
    },
    {
      key: 'action',
      header: t("Actie"),
      cell: (item) =>
        item.action === 'create'
          ? t("Nieuw")
          : item.action === 'update'
            ? t("Bijwerken")
            : item.action === 'error'
              ? t("Fout")
              : t("Overslaan"),
    },
    {
      key: 'certificate',
      header: t("Certificaatnummer"),
      cell: (item) => exportCell(item.payload, 'certificate_no') || '—',
    },
    {
      key: 'welder',
      header: t("Lasser"),
      cell: (item) => exportCell(item.payload, 'name') || '—',
    },
    {
      key: 'validUntil',
      header: t("Geldig tot"),
      cell: (item) => exportCell(item.payload, 'valid_until') || '—',
    },
    { key: 'reason', header: t("Controle"), cell: (item) => item.reason },
  ];
  const renderField = (key: string) => {
    if (key === 'is_active')
      return (
        <select
          disabled={!canWrite}
          value={String(draft[key] ?? true)}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              [key]: event.target.value === 'true',
            }))
          }
        >
          <option value="true">{t("Actief")}</option>
          <option value="false">{t("Inactief")}</option>
        </select>
      );
    if (type === 'inspection-templates' && key === 'exc_class')
      return (
        <select
          value={String(draft[key] ?? 'EXC2')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, [key]: event.target.value }))
          }
        >
          <option value="EXC1">{t("EXC1")}</option>
          <option value="EXC2">{t("EXC2")}</option>
          <option value="EXC3">{t("EXC3")}</option>
          <option value="EXC4">{t("EXC4")}</option>
        </select>
      );
    if (type === 'inspection-templates' && key === 'is_default')
      return (
        <select
          value={String(Boolean(draft[key]))}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              [key]: event.target.value === 'true',
            }))
          }
        >
          <option value="false">{t("Nee")}</option>
          <option value="true">{t("Ja")}</option>
        </select>
      );
    if (key === 'items_json' || key === 'notes')
      return (
        <textarea
          value={String(draft[key] ?? '')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, [key]: event.target.value }))
          }
          style={{ minHeight: key === 'items_json' ? 220 : 96 }}
        />
      );
    if (key === 'kind')
      return (
        <select
          value={String(draft[key] ?? 'WPS')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, [key]: event.target.value }))
          }
        >
          <option value="WPS">{t("WPS")}</option>
          <option value="WPQR">{t("WPQR")}</option>
        </select>
      );
    if (key === 'process')
      return (
        <select
          value={String(draft[key] ?? '')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, [key]: event.target.value }))
          }
        >
          <option value="">{t("Kies proces")}</option>
          <option value="111">{t("111 BMBE")}</option>
          <option value="135">{t("135 MAG")}</option>
          <option value="136">{t("136 MAG gevulde draad")}</option>
          <option value="138">{t("138 MAG metaalpoeder")}</option>
          <option value="141">{t("141 TIG")}</option>
        </select>
      );
    if (key === 'level')
      return (
        <select
          value={String(draft[key] ?? 'IWT')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, [key]: event.target.value }))
          }
        >
          <option value="IWE">{t("IWE")}</option>
          <option value="IWT">{t("IWT")}</option>
          <option value="IWS">{t("IWS")}</option>
          <option value="RWC">{t("RWC")}</option>
        </select>
      );
    return (
      <Input
        type={
          key === 'valid_until' ? 'date' : key === 'email' ? 'email' : 'text'
        }
        disabled={!canWrite}
        value={String(draft[key] ?? '')}
        onChange={(event) =>
          setDraft((current) => ({ ...current, [key]: event.target.value }))
        }
      />
    );
  };
  const renderDocumentSection = () => {
    if (!scope) return null;
    const isExisting = Boolean(editingId && editingId !== 'new');
    return (
      <div
        className="master-data-documents-panel"
        style={{
          marginTop: 20,
          padding: 16,
          border: '1px solid #dbe7ff',
          borderRadius: 16,
          background: '#f8fbff',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div className="section-title-row">
          <div>
            <h3 style={{ margin: 0 }}>{documentLabel}</h3>
            <p className="list-subtle" style={{ margin: '4px 0 0' }}>{t("Upload certificaten, WPS/WPQR-documenten, PDF's en foto's direct bij dit masterdata-record.")}</p>
          </div>
          <label
            className="button button-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
            }}
          >
            <Upload size={16} />{' '}
            {docUploading ? t("Uploaden...") : t("Bestanden toevoegen")}
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
              hidden
              onChange={isExisting ? handleExistingUpload : handlePendingUpload}
              disabled={docUploading || !canWrite}
            />
          </label>
        </div>
        {!isExisting ? (
          <InlineMessage tone="neutral">{t("Nieuwe bestanden worden gekoppeld nadat je dit record opslaat. Geselecteerd: ")}{pendingFiles.length}{t(" bestand(en).")}</InlineMessage>
        ) : null}
        {isExisting && pendingFiles.length > 0 ? (
          <Button
            disabled={!canWrite || docUploading}
            onClick={() =>
              void uploadFilesForEntity(String(editingId), pendingFiles)
            }
          >{t("Resterende bestanden opnieuw uploaden")}</Button>
        ) : null}
        {pendingFiles.length > 0 ? (
          <div className="list-stack compact-list">
            {pendingFiles.map((file, index) => (
              <div key={`${file.name}-${index}`} className="list-row">
                <div>
                  <strong>{file.name}</strong>
                  <div className="list-subtle">
                    {Math.round(file.size / 1024)}{t(" KB · nog te uploaden")}</div>
                </div>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setPendingFiles((current) =>
                      current.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                >
                  <X size={16} />{t(" Verwijderen")}</Button>
              </div>
            ))}
          </div>
        ) : null}
        {isExisting && docLoading ? (
          <LoadingState label={t("{value0} laden...", { value0: documentLabel })} />
        ) : null}
        {docError ? (
          <ErrorState
            title={t("Documenten niet geladen")}
            description={docError}
            onRetry={() => void refreshDocuments(String(editingId))}
          />
        ) : null}
        {isExisting && !docLoading && !docError && docRows.length === 0 ? (
          <EmptyState
            title={t("Geen {value0}", { value0: documentLabel.toLowerCase() })}
            description={t("Voeg hier documenten toe voor deze {value0}.", { value0: title.toLowerCase() })}
          />
        ) : null}
        {isExisting && !docLoading && docRows.length > 0 ? (
          <div className="list-stack compact-list">
            {docRows.map((document) => (
              <div key={String(document.id)} className="list-row">
                <div>
                  <strong>
                    <FileText size={15} /> {document.filename}
                  </strong>
                  <div className="list-subtle">
                    {document.mime_type || t("bestand")} ·{' '}
                    {document.uploaded_at || t("onbekende datum")}
                  </div>
                </div>
                <div className="inline-end-cluster">
                  <Button
                    variant="secondary"
                    onClick={() => void handleDocumentPreview(document)}
                  >
                    <Eye size={16} />{t(" Bekijken")}</Button>
                  <Button
                    variant="secondary"
                    onClick={() => void handleDocumentDownload(document)}
                  >
                    <Download size={16} />{t(" Download")}</Button>
                  <Button
                    variant="ghost"
                    disabled={!canWrite}
                    onClick={() => setDocumentToDelete(document)}
                  >
                    <Trash2 size={16} />{t(" Verwijderen")}</Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {preview ? (
          <div
            style={{
              marginTop: 12,
              border: '1px solid #dbe7ff',
              borderRadius: 12,
              overflow: 'hidden',
              background: '#fff',
            }}
          >
            <div className="section-title-row" style={{ padding: 12 }}>
              <strong>{preview.filename}</strong>
              <Button
                variant="ghost"
                onClick={() => {
                  window.URL.revokeObjectURL(preview.url);
                  setPreview(null);
                }}
              >
                <X size={16} />{t(" Sluiten")}</Button>
            </div>
            {preview.mimeType.startsWith('image/') ? (
              <img
                src={preview.url}
                alt={preview.filename}
                style={{
                  display: 'block',
                  width: '100%',
                  maxHeight: 520,
                  objectFit: 'contain',
                }}
              />
            ) : preview.mimeType.includes('pdf') ? (
              <iframe
                src={preview.url}
                title={preview.filename}
                style={{ width: '100%', height: 520, border: 0 }}
              />
            ) : (
              <div style={{ padding: 16 }}>{t("Voorbeeld niet beschikbaar voor dit bestandstype. Gebruik Download.")}</div>
            )}
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <Card>
      <div className="section-title-row">
        <h3>{title}</h3>
        <div className="inline-end-cluster">
          {!canWrite ? <Badge tone="neutral">{t("Alleen lezen")}</Badge> : null}
          {type === 'welders' ? (
            <>
              <Button
                variant="secondary"
                onClick={() => void exportWelders()}
                disabled={!filteredRows.length}
              >
                <Download size={16} />{t(" Export Excel")}</Button>
              <Button
                variant="secondary"
                onClick={() => welderImportRef.current?.click()}
                disabled={!canWrite}
              >
                <Upload size={16} />{t(" Import Excel")}</Button>
              <input
                ref={welderImportRef}
                type="file"
                accept=".xls,.csv,text/csv,application/vnd.ms-excel"
                hidden
                onChange={(event) =>
                  void importWelders(event.target.files?.[0])
                }
              />
            </>
          ) : null}
          <Button onClick={openCreate} disabled={!canWrite}>
            <Plus size={16} />{t(" Toevoegen")}</Button>
        </div>
      </div>
      {message ? (
        <InlineMessage
          tone={
            !message.endsWith('opgeslagen.') &&
            !message.endsWith('toegevoegd.') &&
            !message.endsWith('verwijderd.')
              ? 'error'
              : 'success'
          }
        >
          {message}
        </InlineMessage>
      ) : null}
      {!canWrite ? (
        <InlineMessage tone="neutral">{t("Je hebt geen schrijfrechten voor {value0}.", { value0: title.toLowerCase() })}</InlineMessage>
      ) : null}
      <div className="toolbar-shell">
        <div className="search-shell inline-search-shell">
          <Search size={16} />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Zoek in {value0}", { value0: title.toLowerCase() })}
          />
        </div>
      </div>
      {isLoading ? <LoadingState label={t("{value0} laden...", { value0: title })} /> : null}
      {isError ? (
        <ErrorState
          title={t("{value0} niet geladen", { value0: title })}
          description={t("De gegevens zijn tijdelijk niet beschikbaar.")}
          onRetry={refetch}
        />
      ) : null}
      {!isLoading && !isError && filteredRows.length === 0 ? (
        <EmptyState
          title={t("Geen {value0}", { value0: title.toLowerCase() })}
          description={t("Pas je zoekterm aan of maak een nieuw item aan.")}
        />
      ) : null}
      {!isLoading && !isError && filteredRows.length > 0 ? (
        <DataTable
          columns={columns}
          rows={filteredRows}
          rowKey={(row) =>
            String(row.id || row.certificate_no || row.code || row.name)
          }
          pageSize={8}
        />
      ) : null}
      <Modal
        open={editorOpen}
        title={editingId ? t("{value0} wijzigen", { value0: title }) : t("{value0} toevoegen", { value0: title })}
        size="large"
        onClose={() => {
          if (
            !docUploading &&
            !createMutation.isPending &&
            !updateMutation.isPending
          )
            setEditorOpen(false);
        }}
      >
        <div>
          {message ? (
            <InlineMessage tone="neutral">{message}</InlineMessage>
          ) : null}
          <div className="wi-editor-grid">
            <div className="wi-form-fields">
              {editableKeys.map((key) => (
                <label
                  key={key}
                  className={
                    key === 'notes' || key === 'items_json'
                      ? 'wi-field-wide'
                      : undefined
                  }
                >
                  <span>{LABEL_MAP[key] || key}</span>
                  {renderField(key)}
                </label>
              ))}
            </div>
            {renderDocumentSection()}
          </div>
          <div className="wi-editor-footer">
            <Button
              onClick={saveRow}
              disabled={
                !canWrite ||
                createMutation.isPending ||
                updateMutation.isPending ||
                docUploading
              }
            >{t("Opslaan")}</Button>
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>{t("Annuleren")}</Button>
          </div>
        </div>
      </Modal>
      <Modal
        open={Boolean(importPreview)}
        title={t("Lassers import controleren")}
        onClose={() => {
          if (!importing) setImportPreview(null);
        }}
      >
        {importPreview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <InlineMessage tone={importPreview.errors ? 'error' : 'success'}>{t("Bestand: ")}{importPreview.filename}{t(" · Nieuw: ")}{importPreview.created}{' '}{t("· Bijwerken: ")}{importPreview.updated}{t(" · Fouten:")}{' '}
              {importPreview.errors}
            </InlineMessage>
            <p className="list-subtle" style={{ margin: 0 }}>{t("Er wordt nog niets opgeslagen. Controleer eerst deze preview. Definitief importeren is alleen mogelijk zonder foutregels.")}</p>
            <DataTable
              columns={previewColumns}
              rows={importPreview.items}
              rowKey={(item) => `${item.rowNumber}-${item.action}`}
              pageSize={10}
            />
            <div className="stack-actions">
              <Button
                onClick={() => void confirmWelderImport()}
                disabled={
                  importing ||
                  importPreview.errors > 0 ||
                  importPreview.created + importPreview.updated === 0
                }
              >
                {importing ? t("Importeren...") : t("Definitief importeren")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setImportPreview(null)}
                disabled={importing}
              >{t("Annuleren")}</Button>
            </div>
          </div>
        ) : null}
      </Modal>
      <ConfirmDialog
        danger
        open={Boolean(deleteRow)}
        title={t("Item verwijderen")}
        description={t("Weet je zeker dat je {value0} wilt verwijderen?", { value0: String(deleteRow?.name || deleteRow?.certificate_no || deleteRow?.code || t("dit item")) })}
        confirmLabel={t("Verwijderen")}
        cancelLabel={t("Annuleren")}
        onConfirm={removeRow}
        onClose={() => setDeleteRow(null)}
      />
      <ConfirmDialog
        danger
        open={Boolean(documentToDelete)}
        title={t("Document verwijderen")}
        description={t("Wil je {value0} verwijderen? Deze bijlage is daarna niet meer beschikbaar.", { value0: documentToDelete?.filename || t("dit document") })}
        confirmLabel={t("Verwijderen")}
        onClose={() => setDocumentToDelete(null)}
        onConfirm={async () => {
          if (documentToDelete) await handleDocumentDelete(documentToDelete);
        }}
      />
    </Card>
  );
}
export default MasterDataManager;
