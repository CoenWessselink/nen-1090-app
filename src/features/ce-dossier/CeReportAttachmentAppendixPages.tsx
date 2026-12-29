import { t, useLanguage } from '@/i18n';
import type { CeDocument } from '@/types/domain';

type R = Record<string, unknown>;

type ReportChrome = {
  header: () => JSX.Element;
  footer: (pageNum: number, totalPages: number) => JSX.Element;
};

function val(value: unknown, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

function record(document: CeDocument): R {
  return document as unknown as R;
}

function rawDocumentSource(document: CeDocument) {
  const row = record(document);
  return String(row.download_url || row.url || row.file_url || row.storage_url || row.public_url || row.href || row.preview_url || '');
}

function imagePreviewSource(raw: string, explicitPreview: string) {
  if (explicitPreview && !explicitPreview.endsWith('/download')) return explicitPreview;
  const match = raw.match(/\/api\/v1\/attachments\/([^/?#]+)\/download/i) || raw.match(/\/attachments\/([^/?#]+)\/download/i);
  if (!match?.[1]) return explicitPreview || raw;
  return `/api/v1/attachments/${match[1]}/preview?max_width=1200`;
}

export function ceDocumentSource(document: CeDocument) {
  const row = record(document);
  const preview = String(row.preview_url || row.thumbnail_url || row.thumb_url || '');
  const raw = rawDocumentSource(document);
  const mime = String(row.mime_type || row.content_type || row.type || '').toLowerCase();
  const fileName = String(row.filename || row.file_name || row.name || '');
  const imageByMime = mime.startsWith('image/');
  const imageByName = /\.(png|jpe?g|webp|gif|bmp|svg)(\?|#|$)/i.test(raw || preview || fileName);
  if (imageByMime || imageByName) return imagePreviewSource(raw, preview);
  return raw;
}

export function ceDocumentName(document: CeDocument) {
  const row = record(document);
  return val(row.file_name || row.filename || row.name || row.title, t("Attachment"));
}

export function ceDocumentMime(document: CeDocument) {
  const row = record(document);
  return String(row.mime_type || row.content_type || row.type || '').toLowerCase();
}

export function photoScopeLabel(value: unknown) {
  switch (value) {
    case "weld": return t("Las");
    case "project": return t("Project");
    case "inspection": return t("Inspectie");
    case "wps": return t("WPS");
    case "material_record":
    case "material": return t("Materiaal");
    case "welder": return t("Lasser");
    default: return val(value);
  }
}

export function ceDocumentScope(document: CeDocument) {
  const row = record(document);
  return photoScopeLabel(row.scope || row.linked_scope || row.scope_type || row.category || t("Project"));
}

export function ceDocumentDate(document: CeDocument) {
  const row = record(document);
  return val(row.uploaded_at || row.created_at || row.date || row.updated_at, '—');
}

export function isCeImageDocument(document: CeDocument) {
  const mime = ceDocumentMime(document);
  const src = ceDocumentSource(document).toLowerCase();
  return mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)(\?|#|$)/i.test(src) || /\/attachments\/[^/?#]+\/preview/i.test(src);
}

export function isCePdfDocument(document: CeDocument) {
  const mime = ceDocumentMime(document);
  const src = rawDocumentSource(document).toLowerCase();
  return mime.includes('pdf') || /\.pdf(\?|#|$)/i.test(src);
}

export function ceDocumentTypeLabel(document: CeDocument) {
  if (isCeImageDocument(document)) return t("Image / photo evidence");
  if (isCePdfDocument(document)) return t("PDF attachment");
  const mime = ceDocumentMime(document);
  if (mime.includes('word') || mime.includes('officedocument.wordprocessingml')) return t("Word document");
  if (mime.includes('excel') || mime.includes('spreadsheet')) return t("Excel document");
  if (mime.includes('text')) return t("Text document");
  return val(mime || record(document).category || record(document).kind, t("Document attachment"));
}

export function appendixLabel(index: number) {
  return `APP-${String(index + 1).padStart(3, "0")}`;
}

export function nonImageAppendixDocuments(documents: CeDocument[]) {
  return documents.filter((document) => !isCeImageDocument(document));
}

export function RenderCeAttachmentAppendixPages({
  documents,
  startPage,
  totalPages,
  header,
  footer,
}: {
  documents: CeDocument[];
  startPage: number;
  totalPages: number;
} & ReportChrome) {
  const language = useLanguage();
  const documentNote = {
    nl: "Het register bevat de bestandsgegevens. Download het originele document apart om het bij het rapport te voegen.",
    en: "The register lists the file details. Download the original separately to include it with the report.",
    de: "Das Verzeichnis enthält die Dateiangaben. Laden Sie das Original separat herunter, um es dem Bericht beizufügen.",
  }[language];
  if (!documents.some(doc => !isCeImageDocument(doc))) return null;
  return (
    <section className="rpt-page rpt-attachment-full-page rpt-anchor-offset"
      id="document-attachments" data-print-section="true">
      {header()}
      <div className="rpt-body">
        <h2>8.1 · {t("PDF- en documentbijlagen")}</h2>
        <p className="rpt-attachment-note">{documentNote}</p>
        {documents.map((doc, index) => {
          if (isCeImageDocument(doc)) return null;
          const src = rawDocumentSource(doc);
          const label = appendixLabel(index);
          return <div key={label} id={`attachment-${label}`} className="rpt-attachment-card rpt-anchor-offset">
            <strong><a href={`#register-${label}`}>{label}</a> · {ceDocumentName(doc)}</strong>
            <div>{ceDocumentTypeLabel(doc)} · {ceDocumentScope(doc)} · {ceDocumentDate(doc)}</div>
            {src && <a href={src} target="_blank" rel="noreferrer">{t("Open originele bijlage")}</a>}
          </div>;
        })}
      </div>
      {footer(startPage, totalPages)}
    </section>
  );
}
