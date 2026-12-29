import { t } from '@/i18n';
const CE_REPORT_TITLE_INSTALLED = '__wipCeReportPdfTitleInstalled__';
const TITLE_RESTORE_DELAY_MS = 3000;
const FILENAME_ENCODER = new TextEncoder();
const REPORT_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

declare global {
  interface Window {
    [CE_REPORT_TITLE_INSTALLED]?: boolean;
  }
}

function isCeReportRoute() {
  return window.location.pathname.replace(/\/+$/, '').endsWith('/ce-report');
}

function cleanFilenamePart(value: unknown, fallback: string, limit = 110) {
  // Match report_filename.py, including Python's whitespace and Unicode rules.
  let raw = (typeof value === 'string' ? value : '')
    // eslint-disable-next-line no-control-regex -- Python treats these four ASCII separators as whitespace.
    .replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, '')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}<>:"/\\|?*]/gu, '-')
    .replace(/\p{White_Space}+/gu, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
  if (!/[\p{L}\p{N}]/u.test(raw)) raw = fallback;
  if (/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(raw.split('.')[0].toUpperCase())) {
    raw = `_${raw}`;
  }
  let result = '';
  let bytes = 0;
  for (const character of raw) {
    const width = FILENAME_ENCODER.encode(character).length;
    if (result.length + character.length > 90 || bytes + width > limit) break;
    result += character;
    bytes += width;
  }
  return result.replace(/[ .]+$/g, '') || fallback;
}

export function canonicalCeReportPdfFilename(
  project: { name?: unknown; client_name?: unknown } | null | undefined,
  generatedAt: string,
  edition?: { version: string; language: "nl" | "en" | "de"; released: boolean; short: boolean },
): string | null {
  if (!generatedAt) return null;
  // The report captures an ISO timestamp once when its source is loaded.
  const generated = new Date(generatedAt);
  if (Number.isNaN(generated.getTime())) return null;
  const parts = REPORT_DATE_FORMAT.formatToParts(generated);
  const date = ['day', 'month', 'year']
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join('-');
  const status = { nl: ["Concept", "Vrijgegeven"], en: ["Draft", "Released"], de: ["Entwurf", "Freigegeben"] };
  const format = { nl: ["Volledig", "Kort"], en: ["Full", "Summary"], de: ["Vollständig", "Kurz"] };
  const suffix = edition ? [
    "", status[edition.language][Number(edition.released)], edition.language.toUpperCase(),
    "v" + cleanFilenamePart(edition.version.slice(0, 10), "0"), format[edition.language][Number(edition.short)],
  ].join("-") : "";
  const limit = Math.floor((220 - FILENAME_ENCODER.encode(suffix).length) / 2);
  const name = cleanFilenamePart(project?.name, t("Project zonder naam"), limit);
  const client = cleanFilenamePart(project?.client_name, t("Opdrachtgever niet vastgelegd"), limit);
  return `${name}-${client}-${date}${suffix}.pdf`;
}

function applyCeReportPdfTitle() {
  if (!isCeReportRoute()) return null;
  const title = document.querySelector('.rpt-page-wrap')?.getAttribute('data-ce-report-pdf-title');
  if (!title) return null;
  if (document.title !== title) document.title = title;
  return title;
}

function scheduleTitleRefresh() {
  if (!isCeReportRoute()) return;
  window.requestAnimationFrame(() => {
    applyCeReportPdfTitle();
  });
}

export function installCeReportPdfTitle() {
  if (typeof window === 'undefined' || window[CE_REPORT_TITLE_INSTALLED]) return;
  window[CE_REPORT_TITLE_INSTALLED] = true;

  const originalPrint = window.print.bind(window);
  window.print = () => {
    applyCeReportPdfTitle();
    originalPrint();
    window.setTimeout(scheduleTitleRefresh, TITLE_RESTORE_DELAY_MS);
  };

  window.addEventListener('beforeprint', () => {
    applyCeReportPdfTitle();
  });
  window.addEventListener('load', scheduleTitleRefresh);
  window.addEventListener('popstate', scheduleTitleRefresh);

  const observer = new MutationObserver(scheduleTitleRefresh);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-ce-report-pdf-title'],
    childList: true,
    subtree: true,
  });

  scheduleTitleRefresh();
}
