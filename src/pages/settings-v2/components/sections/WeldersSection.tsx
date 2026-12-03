import { getLocale } from '@/i18n/language';
import { t, useLanguage } from '@/i18n';
import React, { useRef, useState } from 'react';

import { createWelder, updateWelder } from '@/api/settings';
import { exportStyledXlsx } from '@/lib/xlsxExport';
import EnterpriseCard from '../EnterpriseCard';
import EnterpriseTable from '../EnterpriseTable';
import AttachmentList from '../AttachmentList';

interface WeldersSectionProps {
  rows: any[];
}

type WelderImportRow = Record<string, unknown>;

type WelderImportPayload = WelderImportRow & {
  id?: unknown;
  name: string;
  qualification_expiry: unknown;
  certificate_number: unknown;
  process: unknown;
  material_group: unknown;
  position: unknown;
  status: unknown;
};

const WELDER_EXPORT_COLUMNS = [
  { key: 'id', header: 'ID', width: 24 },
  { key: 'name', get header() { return t("Welder"); }, width: 28, value: (row: any) => row.name || row.full_name || row.display_name || '' },
  { key: 'qualification_expiry', get header() { return t("Qualification Expiry"); }, width: 20, value: (row: any) => row.qualification_expiry || row.valid_until || row.expiry_date || '' },
  { key: 'certificate_number', get header() { return t("Certificate Number"); }, width: 24, value: (row: any) => row.certificate_number || row.wpq_number || row.qualification_number || '' },
  { key: 'standard', get header() { return t("Standard"); }, width: 18, value: (row: any) => row.standard || row.norm || '' },
  { key: 'process', get header() { return t("Process"); }, width: 18, value: (row: any) => row.process || row.welding_process || '' },
  { key: 'material_group', get header() { return t("Material Group"); }, width: 18, value: (row: any) => row.material_group || row.material || '' },
  { key: 'thickness_range', get header() { return t("Thickness Range"); }, width: 20, value: (row: any) => row.thickness_range || '' },
  { key: 'diameter_range', get header() { return t("Diameter Range"); }, width: 20, value: (row: any) => row.diameter_range || '' },
  { key: 'position', get header() { return t("Position"); }, width: 16, value: (row: any) => row.position || row.welding_position || '' },
  { key: 'valid_from', get header() { return t("Valid From"); }, width: 16, value: (row: any) => row.valid_from || row.issue_date || '' },
  { key: 'status', get header() { return t("Status"); }, width: 16, value: (row: any) => row.status || '' },
  { key: 'certificates', get header() { return t("Certificates"); }, width: 14, type: 'integer' as const, value: (row: any) => Array.isArray(row.certificates) ? row.certificates.length : 0 },
];

const HEADER_TO_FIELD: Record<string, string> = {
  id: 'id',
  welder: 'name',
  lasser: 'name',
  name: 'name',
  naam: 'name',
  full_name: 'name',
  'qualification expiry': 'qualification_expiry',
  qualification_expiry: 'qualification_expiry',
  kwalificatie_vervaldatum: 'qualification_expiry',
  vervaldatum: 'qualification_expiry',
  valid_until: 'qualification_expiry',
  'certificate number': 'certificate_number',
  certificate_number: 'certificate_number',
  certificaatnummer: 'certificate_number',
  wpq_number: 'certificate_number',
  qualification_number: 'certificate_number',
  standard: 'standard',
  norm: 'standard',
  process: 'process',
  proces: 'process',
  welding_process: 'process',
  'material group': 'material_group',
  material_group: 'material_group',
  materiaalgroep: 'material_group',
  'thickness range': 'thickness_range',
  thickness_range: 'thickness_range',
  diktebereik: 'thickness_range',
  'diameter range': 'diameter_range',
  diameter_range: 'diameter_range',
  diameterbereik: 'diameter_range',
  position: 'position',
  positie: 'position',
  welding_position: 'position',
  'valid from': 'valid_from',
  valid_from: 'valid_from',
  geldig_vanaf: 'valid_from',
  issue_date: 'valid_from',
  status: 'status',
};

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeHeader(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/_/g, '_');
}

function cellText(value: unknown) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function parseDelimited(text: string): string[][] {
  const delimiter = text.includes('\t') ? '\t' : ';';
  return text
    .split(/\r?\n/)
    .map((line) => line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').replace(/""/g, '"').trim()))
    .filter((line) => line.some(Boolean));
}

function parseHtmlTable(text: string): string[][] {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  return Array.from(doc.querySelectorAll('tr'))
    .map((tr) => Array.from(tr.querySelectorAll('th,td')).map((td) => cellText(td.textContent)))
    .filter((line) => line.some(Boolean));
}

function rowsToImportRows(table: string[][]): WelderImportRow[] {
  let headerIndex = -1;
  let headerMap: Record<number, string> = {};

  table.some((line, index) => {
    const candidate: Record<number, string> = {};
    line.forEach((header, columnIndex) => {
      const normalized = normalizeHeader(header);
      const field = HEADER_TO_FIELD[normalized] || HEADER_TO_FIELD[normalized.replace(/ /g, '_')];
      if (field) candidate[columnIndex] = field;
    });
    if (Object.keys(candidate).length >= 2 || Object.values(candidate).includes('name')) {
      headerIndex = index;
      headerMap = candidate;
      return true;
    }
    return false;
  });

  if (headerIndex < 0) throw new Error(t("Geen geldige kolomkoppen gevonden. Gebruik minimaal Welder/Name en Qualification Expiry."));

  return table.slice(headerIndex + 1).map((line) => {
    const item: WelderImportRow = {};
    Object.entries(headerMap).forEach(([columnIndex, field]) => {
      const value = cellText(line[Number(columnIndex)]);
      if (value) item[field] = value;
    });
    return item;
  }).filter((item) => Object.values(item).some(Boolean));
}

async function readWelderImportRows(file: File): Promise<WelderImportRow[]> {
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error(t("Importeer voorlopig als .xls of CSV. Open het Excel-bestand en kies Opslaan als > Excel 97-2003 werkmap (.xls) of CSV."));
  }
  const text = await file.text();
  const table = /<table|<tr|<html/i.test(text) ? parseHtmlTable(text) : parseDelimited(text);
  return rowsToImportRows(table);
}

function normalizeImportPayload(row: WelderImportRow): WelderImportPayload {
  const name = String(row.name || '').trim();
  return {
    ...row,
    name,
    qualification_expiry: row.qualification_expiry || row.valid_until || row.expiry_date || '',
    certificate_number: row.certificate_number || row.wpq_number || row.qualification_number || '',
    process: row.process || row.welding_process || '',
    material_group: row.material_group || row.material || '',
    position: row.position || row.welding_position || '',
    status: row.status || 'active',
  };
}

export default function WeldersSection({ rows }: WeldersSectionProps) {
  useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleExport() {
    setMessage(null);
    await exportStyledXlsx({
      filename: `WeldInspect-Pro-Welders-${todayStamp()}.xls`,
      sheetName: t("Welders"),
      title: t("WeldInspect Pro — Welders"),
      subtitle: t("Export vanuit Instellingen > Welders · {value0} · {value1} welders", { value0: new Date().toLocaleString(getLocale()), value1: rows.length }),
      summary: [
        { label: t("Aantal welders"), value: rows.length, type: 'integer' },
      ],
      columns: WELDER_EXPORT_COLUMNS,
      rows,
    });
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const importedRows = await readWelderImportRows(file);
      if (!importedRows.length) throw new Error(t("Geen welders gevonden in het Excel-bestand."));

      let created = 0;
      let updated = 0;
      let skipped = 0;
      const existingById = new Map(rows.map((row) => [String(row.id || ''), row]));
      const existingByName = new Map(rows.map((row) => [String(row.name || row.full_name || '').trim().toLowerCase(), row]));

      for (const raw of importedRows) {
        const payload = normalizeImportPayload(raw);
        const name = String(payload.name || '').trim();
        if (!name) {
          skipped += 1;
          continue;
        }
        const existing = payload.id ? existingById.get(String(payload.id)) : existingByName.get(name.toLowerCase());
        if (existing?.id) {
          await updateWelder(existing.id, payload);
          updated += 1;
        } else {
          await createWelder(payload);
          created += 1;
        }
      }

      setMessage(t("Import gereed: {value0} nieuw, {value1} bijgewerkt, {value2} overgeslagen. Pagina wordt vernieuwd.", { value0: created, value1: updated, value2: skipped }));
      window.setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t("Import mislukt. Controleer het Excel-bestand."));
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <EnterpriseCard title={t("Welders")}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button type="button" className="mobile-secondary-button" onClick={() => void handleExport()} disabled={busy || !rows.length}>{t("Export Excel")}</button>
        <button type="button" className="mobile-primary-button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
          {busy ? t("Importeren…") : t("Import Excel")}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xls,.csv,text/csv,application/vnd.ms-excel"
          style={{ display: 'none' }}
          onChange={(event) => void handleImport(event.target.files?.[0])}
        />
      </div>
      {message ? <div className="cg-alert" style={{ marginBottom: 12 }}>{message}</div> : null}
      <EnterpriseTable
        rows={rows}
        columns={[
          {
            key: 'id',
            label: t("ID"),
          },
          {
            key: 'name',
            label: t("Welder"),
          },
          {
            key: 'qualification_expiry',
            label: t("Qualification Expiry"),
          },
        ]}
      />

      {rows.map((row) => (
        <AttachmentList
          key={row.id}
          attachments={row.certificates ?? []}
        />
      ))}
    </EnterpriseCard>
  );
}
