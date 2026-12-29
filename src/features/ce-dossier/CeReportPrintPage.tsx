import { CeInspectionHistory } from "./CeInspectionHistory";
import { t, useLanguage } from '@/i18n';
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSupportReadScope } from "@/features/mobile/WorkflowUI";
import {
  fetchCeAggregate,
  type CeAggregateResponse,
} from "@/api/ceAggregateApi";
import { getCompanySettings } from "@/api/settings";
import { getDossierReview } from "@/api/workflow";
import { startCeReportPrintWhenReady } from "@/lib/ce-report-print-autostart";
import { canonicalCeReportPdfFilename } from "@/lib/ce-report-pdf-title";
import {
  dossierPayloadFromAggregate,
  attachmentsAsCeDocuments,
} from "@/utils/ceAggregateView";
import {
  projectTitle,
  projectCode,
  projectClient,
  normalizeApiError,
} from "@/features/mobile/mobile-utils";
import { useSession } from "@/app/session/SessionContext";
import {
  RenderControlsAuditRows,
  summaryFindings,
  RenderInspectionCompletenessRow,
  RenderWeldControlsTable,
  controlsForWeld,
  inspectionForWeld,
} from "@/features/ce-dossier/ceReportInspectionControls";
import {
  RenderCeAttachmentAppendixPages,
  appendixLabel,
  ceDocumentDate,
  ceDocumentName,
  ceDocumentScope,
  ceDocumentSource,
  ceDocumentTypeLabel,
  isCeImageDocument,
  nonImageAppendixDocuments,
  photoScopeLabel,
} from "@/features/ce-dossier/CeReportAttachmentAppendixPages";
import type { CeDocument, Project } from "@/types/domain";
import {
  documentEvidence,
  indexInspections,
  inspectionOutcomeForWeld,
  reportEvidence,
  sourceHash as actualSourceHash,
} from "./reportEvidence";
import { inspectionResultLabel, normalizeInspectionResult } from "@/features/welds/inspectionEvidence";
import { reportCompleteness } from "./reportCompleteness";
import "./ce-report-print.css";
import "./ce-report-print-parity.css";
import "./ce-report-print-cover-fix.css";
import "./ce-report-output.css";

const printCopy = {
  nl: {
    format: "Afdrukversie", full: "Volledig dossier", short: "Kort overzicht",
    approx: "ca.", page: "A4-pagina", pages: "A4-pagina’s", checks: "Punten", preparing: "Afdruk voorbereiden…",
    details: "Lasregister en vastgelegde afwijkingen. Het volledige dossier bevat alle controlepunten, foto’s en bijlageverwijzingen.",
    attachments: "Open het origineel via de bestandsnaam. Documenten zijn afzonderlijke downloads.",
  },
  en: {
    format: "Print version", full: "Full dossier", short: "Summary",
    approx: "approx.", page: "A4 page", pages: "A4 pages", checks: "Checks", preparing: "Preparing to print…",
    details: "Weld register and recorded nonconformities. The full dossier includes all checks, photos and attachment references.",
    attachments: "Open the original using the file name. Documents are separate downloads.",
  },
  de: {
    format: "Druckversion", full: "Vollständiges Dossier", short: "Kurzübersicht",
    approx: "ca.", page: "A4-Seite", pages: "A4-Seiten", checks: "Punkte", preparing: "Druck wird vorbereitet…",
    details: "Nahtregister und erfasste Abweichungen. Die vollständige Akte enthält alle Prüfpunkte, Fotos und Anhangsverweise.",
    attachments: "Das Original über den Dateinamen öffnen. Dokumente werden separat heruntergeladen.",
  },
};

function val(v: unknown, fallback = "—") {
  if (v === null || v === undefined || v === "") return fallback;
  return String(v);
}

function fmtDate(v?: string | null) {
  if (!v) return "—";
  return String(v).slice(0, 10);
}

function pct(n: number, total: number) {
  if (!total) return 0;
  return Math.round((n / total) * 100);
}

function resultLabel(v?: string) {
  return inspectionResultLabel(v);
}

function resultClass(v?: string) {
  const label = normalizeInspectionResult(v);
  if (label === "conform") return "rpt-status-green";
  if (label === "not_conform") return "rpt-status-red";
  return "rpt-status-blue";
}

const STANDARDS = [
  {
    code: "EN 1090-1",
    get purpose() { return t("CE marking framework"); },
    get evidence() { return t("Project compliance summary"); },
  },
  {
    code: "EN 1090-2",
    get purpose() { return t("Execution class and traceability"); },
    get evidence() { return t("Weld register, materials, WPS"); },
  },
  {
    code: "ISO 3834",
    get purpose() { return t("Welding quality requirements"); },
    get evidence() { return t("WPS/WPQR, coordinator evidence"); },
  },
  {
    code: "ISO 5817",
    get purpose() { return t("Weld acceptance levels"); },
    get evidence() { return t("Weld/NDT result status"); },
  },
  {
    code: "ISO 17637",
    get purpose() { return t("Visual testing"); },
    get evidence() { return t("Inspection records and photos"); },
  },
  {
    code: "ISO 9606-1",
    get purpose() { return t("Welder qualification"); },
    get evidence() { return t("Welder certificates"); },
  },
  {
    code: "ISO 15609 / 15614",
    purpose: "WPS / WPQR",
    get evidence() { return t("Procedure references"); },
  },
  {
    code: "EN 10204",
    get purpose() { return t("Material traceability"); },
    get evidence() { return t("Material certificate register"); },
  },
];

const TOC_ITEMS = [
  { id: "project-summary", get label() { return t("Project en inspectieresultaten"); } },
  { id: "applicable-standards", get label() { return t("Normverwijzingen"); } },
  { id: "dossier-checklist", get label() { return t("Volledigheid dossier"); } },
  { id: "weld-register", get label() { return t("Lasregister"); } },
  { id: "weld-inspections", get label() { return t("Inspecties per las"); } },
  { id: "photo-evidence", get label() { return t("Fotobewijs"); } },
  { id: "certificates-wps", get label() { return t("Certificaten en WPS-documenten"); } },
  { id: "attachments-appendix", get label() { return t("Bijlagenregister"); } },
  { id: "audit-trail", get label() { return t("Herkomst en auditspoor"); } },
  { id: "approval-release", get label() { return t("Beoordeling en vrijgave"); } },
] as const;

type R = Record<string, unknown>;

function docRecord(d: CeDocument): R {
  return d as unknown as R;
}

function firstString(
  source: R | null | undefined,
  keys: string[],
  fallback = "—",
) {
  if (!source) return fallback;
  for (const key of keys) {
    const value = source[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      return String(value);
    }
  }
  return fallback;
}

function weldNumber(weld: R) {
  return firstString(
    weld,
    ["weld_number", "weld_no", "number", "code", "id"],
    "—",
  );
}

function sameId(a: unknown, b: unknown) {
  return String(a || "").trim() !== "" && String(a || "") === String(b || "");
}

function documentMatchesWeld(document: CeDocument, weld: R) {
  const row = docRecord(document);
  const number = weldNumber(weld);
  const explicitWeld = row.weld_id || row.weldId || row.linked_weld_id ||
    (String(row.scope_type || row.scope || "").toLowerCase() === "weld" && row.scope_id);
  if (explicitWeld) return sameId(explicitWeld, weld.id);
  return (
    sameId(row.entity_id, weld.id) ||
    sameId(row.object_id, weld.id) ||
    sameId(row.weld_number, number) ||
    sameId(row.weld_no, number) ||
    sameId(row.weld, number)
  );
}

async function waitForReportAssets() {
  const root = document.querySelector(".rpt-page-wrap");
  const images = Array.from(root?.querySelectorAll("img") || []);
  const frames = Array.from(root?.querySelectorAll("iframe") || []);
  const objects = Array.from(root?.querySelectorAll("object") || []);

  // Subscribe to every attachment before waiting for images. Browsers can
  // finish embedded previews while the company logo or weld photos are loading.
  const previewLoads = [...frames, ...objects].map((preview) =>
    new Promise<void>((resolve) => {
      const finish = () => {
        window.clearTimeout(timer);
        preview.removeEventListener("load", finish);
        preview.removeEventListener("error", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, 2200);
      preview.addEventListener("load", finish);
      preview.addEventListener("error", finish);
    }),
  );

  const imageLoads = images.map((img) => {
      if (img.complete)
        return img.naturalWidth > 0
          ? Promise.resolve()
          : Promise.reject(
              new Error(
                t("Rapportafbeelding kon niet worden geladen: {value0}", { value0: img.alt || "image" }),
              ),
            );
      return new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () =>
            reject(
              new Error(
                t("Niet alle rapportafbeeldingen zijn beschikbaar. Laad opnieuw voordat je afdrukt."),
              ),
            ),
          12000,
        );
        img.addEventListener(
          "load",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
        img.addEventListener(
          "error",
          () => {
            window.clearTimeout(timer);
            reject(
              new Error(
                t("Rapportafbeelding kon niet worden geladen: {value0}", { value0: img.alt || "image" }),
              ),
            );
          },
          { once: true },
        );
      });
    });
  await Promise.all([...imageLoads, ...previewLoads]);

  if (
    document.querySelector(".rpt-page-wrap") === root &&
    document.documentElement.getAttribute("data-ce-report-blocked") !== "1"
  )
    document.documentElement.setAttribute("data-ce-report-ready", "1");
}

export function CeReportPrintPage() {
  useLanguage();
  const { projectId = "" } = useParams();
  const support = useSupportReadScope();
  if (support)
    return (
      <main className="wi-page" data-ce-report-blocked="true">
        <h1>{t("Rapportvoorbeeld")}</h1>
        <p>{t("Rapportexport valt buiten deze meekijksessie.")}</p>
        <Link to={`/projecten/${projectId}/overzicht`}>{t("Terug naar het project")}</Link>
      </main>
    );
  return <ReportPrintDocument key={projectId} />;
}
function ReportPrintDocument() {
  const language = useLanguage();
  const copy = printCopy[language];
  const [summary, setSummary] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const { projectId = "" } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [aggregate, setAggregate] = useState<CeAggregateResponse | null>(null);
  const [payload, setPayload] = useState<R | null>(null);
  const [companySettings, setCompanySettings] = useState<R | null>(null);
  const [documents, setDocuments] = useState<CeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [reloadId, setReloadId] = useState(0);
  const [generatedAt, setGeneratedAt] = useState("");

  const session = useSession();

  const loadAll = useCallback(async () => {
    const [agg, company, review] = await Promise.all([
      fetchCeAggregate(projectId),
      getCompanySettings(),
      getDossierReview(projectId),
    ]);
    if (!agg || !agg.project || String(agg.project.id || "") !== projectId) {
      throw new Error(
        t("De rapportbron hoort niet bij het geselecteerde project."),
      );
    }
    for (const key of [
      "welds",
      "inspections",
      "materials",
      "wps",
      "welders",
      "attachments",
    ] as const) {
      if (!Array.isArray(agg[key]))
        throw new Error(t("De rapportbron is onvolledig: {value0} ontbreekt.", { value0: key }));
    }
    if (
      review.project_id !== projectId ||
      actualSourceHash(agg as unknown as R) !== review.source_hash
    )
      throw new Error(
        t("De bron is gewijzigd of de rapporthash ontbreekt. Laad de actuele rapportbron opnieuw."),
      );
    return { agg: { ...agg, review_state: review }, company };
  }, [projectId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setAssetError(null);
    setAggregate(null);
    setPayload(null);
    setProject(null);
    setDocuments([]);
    document.documentElement.removeAttribute("data-ce-report-ready");
    document.documentElement.setAttribute("data-ce-report-blocked", "1");
    window.__wipCeReportPrintAutostartFired__ = false;
    loadAll()
      .then(({ agg, company }) => {
        if (!active) return;
        setAggregate(agg);
        setPayload(dossierPayloadFromAggregate(agg));
        setDocuments(attachmentsAsCeDocuments(agg.attachments));
        setProject(agg.project as Project);
        setCompanySettings(
          company && typeof company === "object" ? (company as R) : null,
        );
        setGeneratedAt(new Date().toISOString());
        document.documentElement.removeAttribute("data-ce-report-blocked");
      })
      .catch((cause) => {
        if (active)
          setError(
            normalizeApiError(
              cause,
              t("De rapportbron kon niet worden geladen. Afdrukken blijft geblokkeerd totdat de bron beschikbaar is."),
            ),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      document.documentElement.removeAttribute("data-ce-report-ready");
      document.documentElement.setAttribute("data-ce-report-blocked", "1");
    };
  }, [loadAll, reloadId]);

  useEffect(() => {
    if (loading || error || !aggregate) return undefined;
    let active = true;
    const frame = window.requestAnimationFrame(() => {
      void waitForReportAssets()
        .then(() => {
          if (active) void startCeReportPrintWhenReady();
        })
        .catch((cause) => {
          if (!active) return;
          document.documentElement.removeAttribute("data-ce-report-ready");
          document.documentElement.setAttribute("data-ce-report-blocked", "1");
          setAssetError(
            normalizeApiError(
              cause,
              t("Niet alle rapportbestanden zijn geladen. Probeer opnieuw voordat je afdrukt."),
            ),
          );
        });
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, [loading, error, aggregate, summary]);

  const printReport = useCallback(async () => {
    if (loading || error || assetError || !aggregate || preparing) return;
    setPreparing(true);
    try {
      await waitForReportAssets();
      await document.fonts?.ready;
      if (
        document.documentElement.getAttribute("data-ce-report-ready") === "1" &&
        document.documentElement.getAttribute("data-ce-report-blocked") !== "1"
      )
        window.print();
    } catch (cause) {
      document.documentElement.setAttribute("data-ce-report-blocked", "1");
      setAssetError(
        normalizeApiError(
          cause,
          t("Niet alle rapportbestanden zijn geladen. Probeer opnieuw voordat je afdrukt."),
        ),
      );
    } finally {
      setPreparing(false);
    }
  }, [loading, error, assetError, aggregate, preparing]);

  const completeness = reportCompleteness((aggregate as unknown as R | null)?.review_state);
  const score = completeness.percentage;
  const completenessLabel = score === null ? t("Niet vastgesteld") : `${score}%`;
  const completenessRatio = completeness.total
    ? t("{value0} van {value1} onderbouwd", { value0: completeness.satisfied, value1: completeness.total })
    : t("Geen dossieronderbouwing aangeleverd");

  const welds = useMemo(() => (aggregate?.welds || []) as R[], [aggregate]);
  const inspections = useMemo(
    () => indexInspections((aggregate?.inspections || []) as R[]),
    [aggregate],
  );
  const materials = useMemo(
    () => (aggregate?.materials || []) as R[],
    [aggregate],
  );
  const wpsRows = useMemo(() => (aggregate?.wps || []) as R[], [aggregate]);
  const welders = useMemo(() => (aggregate?.welders || []) as R[], [aggregate]);
  const { photoDocuments, attachmentRefs, photoRefs } = useMemo(() => {
    const photoDocuments: CeDocument[] = [];
    const attachmentRefs = new Map<string, { anchor: string; label: string }>();
    const photoRefs = new Map<CeDocument, { anchor: string; label: string }>();
    documents.forEach((doc, index) => {
      const id = String(docRecord(doc).id ?? "");
      const image = isCeImageDocument(doc);
      const label = appendixLabel(index);
      // Only a stable source ID identifies a duplicate. Different files often share a name.
      const ref = (id && attachmentRefs.get(id)) ||
        { label, anchor: `${image ? "photo" : "attachment"}-${label}` };
      if (id) attachmentRefs.set(id, ref);
      if (image) {
        photoRefs.set(doc, ref);
        if (ref.label === label) photoDocuments.push(doc);
      }
    });
    return { photoDocuments, attachmentRefs, photoRefs };
  }, [documents]);
  // Keep the overview and the detail pages on the same set of controls,
  // outcomes and image links. Compute once, not again per table and page.
  const weldRows = useMemo(
    () => welds.map((weld, index) => {
      const controls = controlsForWeld(weld, inspections);
      const inspection = inspectionForWeld(weld, inspections);
      const files = new Set(controls.flatMap(control =>
        Array.isArray(control.evidence_attachment_ids) ? control.evidence_attachment_ids.map(String) : []));
      return {
        weld,
        ordinal: index + 1,
        outcome: inspectionOutcomeForWeld(weld, inspections),
        controls, inspection, inspectionId: String(inspection?.id || ""),
        count: controls.length,
        photos: photoDocuments.filter(doc => {
          const row = docRecord(doc);
          return files.has(String(row.id)) || documentMatchesWeld(doc, weld) ||
            (row.scope_type === "inspection" && sameId(row.scope_id, inspection?.id));
        }),
      };
    }),
    [welds, inspections, photoDocuments],
  );
  const findings = summary ? weldRows.flatMap(({ weld, controls, inspectionId }) =>
    summaryFindings(controls, aggregate?.inspection_template_presentations?.[inspectionId])
      .map(finding => ({ ...finding, number: weldNumber(weld) }))) : [];
  const photoWelds = useMemo(() => {
    const labels = new Map<CeDocument, string[]>();
    for (const { weld, photos, controls } of weldRows) {
      for (const doc of photos) {
        const group = labels.get(doc) ?? [];
        const id = String(docRecord(doc).id ?? "");
        const points = controls.flatMap((item, index) =>
          id && Array.isArray(item.evidence_attachment_ids) && item.evidence_attachment_ids.some(value => String(value) === id)
            ? ["#" + (index + 1)] : []);
        group.push(weldNumber(weld) + (points.length ? " (" + points.join(", ") + ")" : ""));
        labels.set(doc, group);
      }
    }
    return labels;
  }, [weldRows]);
  const sourceLinks = useMemo(() => {
    const groups = new Map<string, { anchor: string; label: string }[]>();
    documents.forEach((doc, index) => {
      const row = docRecord(doc);
      if (!row.scope_id) return;
      const scope = row.scope_type === "material_record" ? "material" : row.scope_type;
      const key = String(scope) + ":" + String(row.scope_id);
      const label = appendixLabel(index);
      const ref = photoRefs.get(doc) || { label, anchor: "attachment-" + label };
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ref);
    });
    return groups;
  }, [documents, photoRefs]);
  function sourceEvidence(scope: string, row: R) {
    return sourceLinks.get(scope + ":" + String(row.id))?.map(ref =>
      <a key={ref.label} href={`#${ref.anchor}`}> {ref.label}</a>);
  }
  const documentAppendixRows = useMemo(
    () => nonImageAppendixDocuments(documents),
    [documents],
  );

  // Only consecutive welds without controls, an inspection result or photos
  // may share a sheet. All original fields and their register order remain.
  const weldSheets = useMemo(() => {
    const sheets: (typeof weldRows)[] = [];
    let open: typeof weldRows = [];
    for (const row of weldRows) {
      if (row.count || row.photos.length || row.outcome !== "uninspected") {
        sheets.push([row]);
        open = [];
      } else {
        if (!open.length) sheets.push(open);
        open.push(row);
        if (open.length === 3) open = [];
      }
    }
    return sheets;
  }, [weldRows]);
  const detailedWeldPageCount = Math.max(weldSheets.length, 1);
  const photoPage = 7 + detailedWeldPageCount;
  const certificatesPage = photoPage + 1;
  const appendixPage = photoPage + 2;
  const attachmentDetailsStartPage = appendixPage + 1;
  const auditPage = attachmentDetailsStartPage + Number(documentAppendixRows.length > 0);
  const totalPages = auditPage;
  // Indicative A4 lengths. Only the browser knows final pagination after
  // laying out notes, translated labels, photos and custom print settings.
  const registerExtra = Math.max(0, Math.ceil((welds.length - 28) / 35));
  const approximatePages = summary ? 1 + Math.max(0, Math.ceil((welds.length + findings.reduce((lines, item) => lines + 1 + Math.ceil(item.note.length / 130), 0) - 19) / 32))
    : 1 + registerExtra + Math.ceil(3.2 + documentAppendixRows.length / 6 + photoDocuments.length / 4
      + weldRows.reduce((pages, { count, inspection }) => pages + (count ? 0.28 + count / (language === "nl" ? 51 : 45) : 0.25)
        + (Array.isArray(inspection?.repair_history) ? inspection.repair_history.length / 12 : 0)
        + String(inspection?.notes || "").length / 2400, 0));

  const exportId = useMemo(
    () => crypto.randomUUID?.() || `rpt-${Date.now()}`,
    [],
  );
  const generatedBy = session?.user?.email || "system";
  const projName = project ? projectTitle(project) : t("Project");
  const projCode = project ? projectCode(project) : projectId;
  const projClient = projectClient(project);
  const projExc = firstString(
    project as R | null,
    ["execution_class", "executieklasse", "exc_class"],
    t("Executieklasse niet aangeleverd"),
  );
  const reviewBasis = ((aggregate as unknown as R | null)?.review_state as {report_basis?: {manufacturer: string; acceptance_level: string}} | undefined)?.report_basis;
  const tenantName = reviewBasis ? reviewBasis.manufacturer || t("Niet vastgelegd") : firstString(
    companySettings,
    [
      "display_name",
      "company_name",
      "legal_name",
      "name",
      "tenant_name",
      "manufacturer_name",
    ],
    t("Niet vastgelegd"),
  );
  const tenantLogo = firstString(
    companySettings,
    [
      "logo_url",
      "logo_download_url",
      "logoUrl",
      "logo",
      "company_logo_url",
      "companyLogoUrl",
      "tenant_logo_url",
      "tenantLogoUrl",
      "brand_logo_url",
      "image_url",
    ],
    "",
  );
  const tenantAddress = firstString(
    companySettings,
    ["address_line", "address", "street", "postal_address"],
    "—",
  );
  const tenantPostal = firstString(
    companySettings,
    ["postal_code", "zip", "postcode"],
    "",
  );
  const tenantCity = firstString(
    companySettings,
    ["city", "place", "town"],
    "",
  );
  const tenantCountry = firstString(
    companySettings,
    ["country", "country_name"],
    "",
  );
  const tenantContact =
    [tenantAddress, tenantPostal, tenantCity, tenantCountry]
      .filter((v) => v && v !== "—")
      .join(" · ") || "—";
  const acceptanceLevel = reviewBasis ? reviewBasis.acceptance_level || t("Niet vastgelegd") : firstString(
    project as R | null,
    ["acceptance_level", "acceptance_class"],
    firstString(
      payload,
      ["acceptance_level", "acceptanceLevel", "quality_level", "qualityLevel"],
      t("Niet vastgelegd in de projectbron"),
    ),
  );
  const iso3834Level = firstString(project as R | null, ["iso3834_level"], "ISO 3834");
  const evidence = reportEvidence((aggregate || {}) as unknown as R);
  const sourceHash = evidence.sourceHash || t("Niet aangeleverd");
  const reportStatusClass = `rpt-status-${evidence.tone}`;
  const normLine = t("EN 1090 · ISO 3834 · ISO 5817 · Onderbouwing lasinspecties");

  // Named @page margin boxes inherit custom properties from the root.
  // Use a quoted string value so the project code is always literal text.
  const sheetLabel = [projCode.slice(0, 40), ...(summary ? [copy.short] : []), evidence.label, generatedAt.slice(0, 10),
    t("Export ID ") + exportId.slice(0, 8)].join(" · ");
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--weld-sheet-label", JSON.stringify(sheetLabel));
    return () => { root.style.removeProperty("--weld-sheet-label"); };
  }, [sheetLabel]);

  function header() {
    return (
      <div className="rpt-header rpt-brand-header">
        <div className="rpt-header-left">
          <img className="rpt-weld-logo" src="/weldinspect-logo.svg"
            alt={t("WeldInspect Pro logo")} width="172" height="40" />
        </div>
        <div className="rpt-header-center">
          <span>
            {projCode} · {normLine}
          </span>
          <strong className={reportStatusClass} style={{ display: "block" }}>
            {evidence.label}
          </strong>
        </div>
        <div className="rpt-header-right rpt-tenant-logo-box">
          {tenantLogo ? (
            <img src={tenantLogo} alt={t("{value0} logo", { value0: tenantName })} />
          ) : (
            <strong>{tenantName}</strong>
          )}
          <small>{t("Bedrijfslogo")}</small>
        </div>
      </div>
    );
  }

  function footer(pageNum: number, totalPagesCount: number) {
    return (
      <div className="rpt-footer">
        <span>
          {projCode} · {evidence.label}
        </span>
        <span>{t("Export ID ")}{exportId.slice(0, 8)}… ·{" "}
          {generatedAt.slice(0, 16).replace("T", " ")} · {t("Onderdeel")} {pageNum}{t(" van ")}{totalPagesCount}
        </span>
      </div>
    );
  }

  if (loading) return <div className="rpt-loading">{t("Rapport laden…")}</div>;
  if (error || !aggregate)
    return (
      <div className="rpt-loading rpt-error" role="alert">
        <p>{error || t("De rapportbron is niet beschikbaar.")}</p>
        <p>{t("Er is geen rapport aangemaakt.")}</p>
        <button type="button" onClick={() => setReloadId((value) => value + 1)}>{t("Opnieuw laden")}</button>
      </div>
    );

  const checklistRows = completeness.rows;
  const pdfTitle = canonicalCeReportPdfFilename(
    { name: project?.name, client_name: project?.client_name },
    generatedAt,
    { version: evidence.sourceHash || exportId, language, released: evidence.released, short: summary },
  )?.slice(0, -4);

  const register = (
    <div className="rpt-register-scroll" role="region" aria-label={t("Lasregister")} tabIndex={0}>
    <table className="rpt-table rpt-table-compact rpt-register-table">
      <colgroup>
        {[12,12,14,11,9,10,16,8,8].map((width, i) => <col key={i} style={{ width: width + "%" }} />)}
      </colgroup>
      <thead>
        <tr>
          <th>{t("Las")}</th>
          <th>{t("Locatie")}</th>
          <th>{t("Lasmethode")}</th>
          <th>{t("Materiaal")}</th>
          <th>{t("WPS")}</th>
          <th>{t("Lasser")}</th>
          <th>{t("Resultaat")}</th>
          <th title={t("Controlepunten")}>{copy.checks}</th>
          <th>{t("Foto’s")}</th>
        </tr>
      </thead>
      <tbody>
        {welds.length ? (
          weldRows.map(({ weld: w, photos: weldPhotos, outcome, count }, i) => {
            return (
              <tr key={String(w.id || i)}>
                <td>
                  <strong>
                    {weldNumber(w)}
                  </strong>
                </td>
                <td>{val(w.location)}</td>
                <td>{val(w.process || w.welding_process)}</td>
                <td>
                  {val(w.material || w.material_name || w.material_grade)}
                </td>
                <td>{val(w.wps || w.wps_number || w.wps_id)}</td>
                <td>{val(w.welder_name || w.welders || w.welder_id)}</td>
                <td
                  className={resultClass(outcome)}
                >
                  {resultLabel(outcome)}
                </td>
                <td
                  className={
                    count === 0
                      ? "rpt-status-red"
                      : "rpt-status-green"
                  }
                >
                  {count || t("Ontbreekt")}
                </td>
                <td>
                  {weldPhotos.length ||
                    val(w.photo_count || w.photos_count || "")}
                </td>
              </tr>
            );
          })
        ) : (
          <tr>
            <td colSpan={9} className="rpt-empty">{t("Geen lassen geregistreerd")}</td>
          </tr>
        )}
      </tbody>
    </table>
    </div>
  );

  function changeFormat(short: boolean) {
    if (short === summary || preparing) return;
    document.documentElement.removeAttribute("data-ce-report-ready");
    document.documentElement.removeAttribute("data-ce-report-blocked");
    setAssetError(null);
    setSummary(short);
    window.scrollTo(0, 0);
  }

  return (
    <div className="rpt-page-wrap" key={summary ? "short" : "full"}
      data-ce-report-pdf-title={pdfTitle}>
      <div className="rpt-print-tools">
        <select aria-label={copy.format} value={summary ? "short" : "full"} disabled={preparing}
          onChange={event => changeFormat(event.target.value === "short")}>
          <option value="full">{copy.full}</option>
          <option value="short">{copy.short}</option>
        </select>
        <span className="rpt-size" aria-live="polite">
          {copy.approx} {approximatePages} {approximatePages === 1 ? copy.page : copy.pages}
        </span>
        <button type="button" className="rpt-print-btn" disabled={Boolean(assetError) || preparing}
          aria-busy={preparing} onClick={() => void printReport()}>
          {preparing ? copy.preparing : evidence.released
            ? t("Afdrukken / PDF opslaan")
            : t("Concept afdrukken / PDF opslaan")}
        </button>
      </div>
      {assetError ? (
        <div role="alert" className="rpt-error">
          <p>{assetError}</p>
          <button
            type="button"
            onClick={() => setReloadId((value) => value + 1)}
          >{t("Opnieuw laden")}</button>
        </div>
      ) : null}

      {summary ? (
        <section className="rpt-page rpt-summary" data-print-section="true">
          {header()}
          <div className="rpt-body">
            <h1>{copy.short} · {projName}</h1>
            <p>{t("Projectnummer ")}{projCode} · {projClient} · {projExc}</p>
            <p className="rpt-summary-notice">{copy.details}</p>
            <dl className="rpt-summary-status">
              <div><dt>{t("Dossierstatus")}</dt><dd>{evidence.label}</dd></div>
              <div><dt>{t("Volledigheid dossier")}</dt><dd>{completenessLabel}</dd></div>
              <div><dt>{t("Beoordeelde lassen")}</dt><dd>{evidence.inspected} / {evidence.total}</dd></div>
            </dl>
            <p className="rpt-mono">{t("Bronhash")} · {sourceHash}</p>
            <p>{t("Rapport-ID")} · {exportId} · {fmtDate(generatedAt)}</p>
            <h2>{t("Lasregister")}</h2>
            {register}
            {findings.length > 0 && (
              <div className="rpt-summary-findings">
                <h2>{t("Afwijkingen")} · {findings.length}</h2>
                {findings.map(({ number, point, index, note }, i) => (
                  <div key={i}>
                    <strong>{number} · #{index + 1} · {point}</strong>
                    <p>{note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          {footer(1, 1)}
        </section>
      ) : (
      <>
      <section className="rpt-page rpt-cover" data-print-section="true">
        {header()}
        <div className="rpt-cover-body">
          <h1>{t("Lasinspectie- en CE-rapport")}</h1>
          <p className="rpt-cover-norms">{t("EN 1090 · ISO 3834 · ISO 5817 · ISO 17637 · ISO 9606-1 · EN 10204")}</p>
          <div className="rpt-cover-status">
            <span className={`rpt-pill ${reportStatusClass}`}>
              {evidence.label.toUpperCase()}
            </span>
            <span className="rpt-pill rpt-pill-outline">{projExc}</span>
          </div>
          <div className="rpt-cover-grid">
            <div>
              <span>{t("PROJECT")}</span>
              <strong>{projName}</strong>
              <small>{t("Projectnummer ")}{projCode}</small>
            </div>
            <div>
              <span>{t("OPDRACHTGEVER")}</span>
              <strong>{projClient}</strong>
              <small>{tenantName}</small>
            </div>
            <div>
              <span>{t("VOLLEDIGHEID")}</span>
              <strong>{completenessLabel}</strong>
              <small>
                {completenessRatio}{t("; vrijgave wordt afzonderlijk beoordeeld")}</small>
            </div>
          </div>
          <table className="rpt-table rpt-meta-table">
            <thead>
              <tr>
                <th>{t("Projectgegeven")}</th>
                <th>{t("Waarde")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("Projectnaam")}</td>
                <td>{projName}</td>
              </tr>
              <tr>
                <td>{t("Projectnummer")}</td>
                <td>{projCode}</td>
              </tr>
              <tr>
                <td>{t("Opdrachtgever / bedrijf")}</td>
                <td>{projClient}</td>
              </tr>
              <tr>
                <td>{t("Bedrijf / fabrikant")}</td>
                <td>{tenantName}</td>
              </tr>
              <tr>
                <td>{t("Adres / contact")}</td>
                <td>{tenantContact}</td>
              </tr>
              <tr>
                <td>{t("Executieklasse")}</td>
                <td>{projExc}</td>
              </tr>
              <tr>
                <td>{t("Acceptatieniveau")}</td>
                <td>{acceptanceLevel}</td>
              </tr>
              <tr>
                <td>{t("Aangemaakt door")}</td>
                <td>{generatedBy}</td>
              </tr>
              <tr>
                <td>{t("Bronhash")}</td>
                <td className="rpt-mono">{sourceHash}</td>
              </tr>
              <tr>
                <td>{t("Rapport-ID")}</td>
                <td className="rpt-mono">{exportId}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {footer(1, totalPages)}
      </section>

      <section className="rpt-page" data-print-section="true">
        {header()}
        <div className="rpt-body">
          <h2>{t("Inhoudsopgave")}</h2>
          <ol className="rpt-toc">
            {TOC_ITEMS.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`}>{item.label}</a>
                {item.id === "attachments-appendix" && documentAppendixRows.length > 0 && (
                  <a className="rpt-toc-appendix" href="#document-attachments">
                    {t("PDF- en documentbijlagen")}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </div>
        {footer(2, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="project-summary"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("1. Project en inspectieresultaten")}</h2>
          <div className="rpt-kpi-grid">
            <div className="rpt-kpi">
              <span>{t("DOSSIERSTATUS")}</span>
              <strong className={reportStatusClass}>{evidence.label}</strong>
              <small>{t("Gebaseerd op vastgelegde inspecties en vrijgave")}</small>
            </div>
            <div className="rpt-kpi">
              <span>{t("DOSSIER")}</span>
              <strong>{completenessLabel}</strong>
              <small>{completenessRatio}</small>
            </div>
            <div className="rpt-kpi">
              <span>{t("LASSEN")}</span>
              <strong>{welds.length}</strong>
              <small>{inspections.length}{t(" inspectieregistraties")}</small>
            </div>
            <div className="rpt-kpi">
              <span>{t("BIJLAGEN")}</span>
              <strong>{documents.length}</strong>
              <small>
                {photoDocuments.length}{t(" photos · ")}{documentAppendixRows.length}{" "}{t("documents")}</small>
            </div>
          </div>
          <div className="rpt-score-bar-row">
            <div>
              <span>{t("Volledigheid")}</span>
              {score !== null ? (
                <div className="rpt-score-bar">
                  <span style={{ width: `${score}%` }} />
                </div>
              ) : null}
              <strong>{completenessLabel}</strong>
            </div>
            <div>
              <span>{t("Beoordeelde lassen")}</span>
              <div className="rpt-score-bar">
                <span
                  style={{
                    width: `${pct(evidence.inspected, evidence.total)}%`,
                  }}
                />
              </div>
              <strong>{evidence.total ? t("{value0}/{value1}", { value0: evidence.inspected, value1: evidence.total }) : t("Geen lassen")}</strong>
            </div>
          </div>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>{t("Onderdeel")}</th>
                <th>{t("Status")}</th>
                <th>{t("Toelichting")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("Dossierstatus")}</td>
                <td className={reportStatusClass}>{evidence.label}</td>
                <td>{t("Een volledigheidspercentage verleent geen goedkeuring of vrijgave")}</td>
              </tr>
              <tr>
                <td>{t("Geregistreerde lassen")}</td>
                <td>{welds.length}</td>
                <td>{welds.length}{t(" weld records")}</td>
              </tr>
              <tr>
                <td>{t("Inspectieregistraties")}</td>
                <td>{inspections.length}</td>
                <td>{inspections.length}{t(" inspectieregistraties linked")}</td>
              </tr>
              <tr>
                <td>{t("Fotobewijs")}</td>
                <td
                  className={
                    photoDocuments.length
                      ? "rpt-status-green"
                      : "rpt-status-red"
                  }
                >
                  {photoDocuments.length ? t("Aanwezig") : t("Ontbreekt")}
                </td>
                <td>{photoDocuments.length}{t(" linked inspection photos")}</td>
              </tr>
              <tr>
                <td>{t("PDF- en documentbijlagen")}</td>
                <td
                  className={
                    documentAppendixRows.length
                      ? "rpt-status-green"
                      : "rpt-status-blue"
                  }
                >
                  {documentAppendixRows.length
                    ? t("Included")
                    : t("Geen aanvullende documenten")}
                </td>
                <td>
                  {documentAppendixRows.length}{t(" non-image attachments in register and appendix pages")}</td>
              </tr>
              <tr>
                <td>{t("Totaal bijlagen")}</td>
                <td
                  className={
                    documents.length ? "rpt-status-green" : "rpt-status-red"
                  }
                >
                  {documents.length ? t("Aanwezig") : t("Ontbreekt")}
                </td>
                <td>
                  {documents.length}{t(" linked documents, certificates and photos")}</td>
              </tr>
              <tr>
                <td>{t("Lassers")}</td>
                <td>{welders.length}</td>
                <td>
                  {welders.length}{t(" welder records linked; approval listed below")}</td>
              </tr>
              <tr>
                <td>{t("WPS")}</td>
                <td>{wpsRows.length}</td>
                <td>{wpsRows.length}{t(" welding procedure specifications")}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {footer(3, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="applicable-standards"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("2. Normverwijzingen")}</h2>
          <p>{t("The standards below are reference topics. Confirm applicability and edition against the approved project basis.")}</p>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>{t("Norm")}</th>
                <th>{t("Doel")}</th>
                <th>{t("Onderbouwing in dossier")}</th>
                <th>{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {STANDARDS.map((std) => (
                <tr key={std.code}>
                  <td>
                    <strong>{std.code === "ISO 3834" ? iso3834Level : std.code}</strong>
                  </td>
                  <td>{std.purpose}</td>
                  <td>{std.evidence}</td>
                  <td className="rpt-status-blue">{t("Toepasselijkheid op dit project niet vastgesteld")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer(4, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="dossier-checklist"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("3. Volledigheid dossier")}</h2>
          <div className="rpt-checklist-score">{t("Volledigheid dossier ")}<strong>{completenessLabel}</strong> · {completenessRatio}
          </div>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>{t("Controleonderdeel")}</th>
                <th>{t("Status")}</th>
                <th>{t("Toelichting")}</th>
              </tr>
            </thead>
            <tbody>
              {checklistRows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td
                    className={
                      row.status === "Onderbouwd"
                        ? "rpt-status-green"
                        : row.status === "Aanvulling nodig"
                          ? "rpt-status-red"
                          : "rpt-status-blue"
                    }
                  >
                    {t(row.status)}
                  </td>
                  <td>{row.detail}</td>
                </tr>
              ))}
              {!checklistRows.length ? (
                <tr>
                  <td colSpan={3}>{t("De dossieronderbouwing is niet vastgesteld. Er zijn geen beoordeelbare dossieronderdelen aangeleverd.")}</td>
                </tr>
              ) : null}
              <RenderInspectionCompletenessRow
                welds={welds}
                inspections={inspections}
              />
            </tbody>
          </table>
        </div>
        {footer(5, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="weld-register"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("4. Lasregister")}</h2>
          {register}
        </div>
        {footer(6, totalPages)}
      </section>

      {welds.length ? (
        weldSheets.map((sheet, i) => {
          return (
            <section
              className="rpt-page rpt-anchor-offset"
              id={i === 0 ? "weld-inspections" : undefined}
              data-print-section="true"
              key={String(sheet[0].weld.id || i)}
            >
              {header()}
              {sheet.map(({ weld: w, photos: weldPhotos, outcome, ordinal, inspection }) => (
                <div className={sheet.length > 1 ? "rpt-body rpt-short-weld" : "rpt-body"} key={ordinal}>
                  <h2>
                    5.{ordinal}{t(". Detailed weld inspection —")}{" "}
                    {weldNumber(w)}
                  </h2>
                  <div className="rpt-inspection-card">
                    <div className="rpt-inspection-head">
                      <strong>{t("Weld inspection —")}{" "}
                        {weldNumber(w)}
                      </strong>
                      <span
                        className={`rpt-pill-sm ${resultClass(outcome)}`}
                      >
                        {resultLabel(outcome).toUpperCase()}
                      </span>
                    </div>
                    <div className="rpt-inspection-grid">
                      <div>
                        <span>{t("Locatie")}</span>
                        <strong>{val(w.location)}</strong>
                      </div>
                      <div>
                        <span>{t("Onderdeel")}</span>
                        <strong>{val(w.assembly || w.assembly_name)}</strong>
                      </div>
                      <div>
                        <span>{t("Lasmethode")}</span>
                        <strong>{val(w.process || w.welding_process)}</strong>
                      </div>
                      <div>
                        <span>{t("Materiaal")}</span>
                        <strong>
                          {val(w.material || w.material_name || w.material_grade)}
                        </strong>
                      </div>
                      <div>
                        <span>{t("Dikte")}</span>
                        <strong>
                          {val(w.thickness || w.material_thickness)}
                        </strong>
                      </div>
                      <div>
                        <span>{t("WPS")}</span>
                        <strong>{val(w.wps || w.wps_number || w.wps_id)}</strong>
                      </div>
                      <div>
                        <span>{t("Lasser(s)")}</span>
                        <strong>
                          {val(w.welder_name || w.welders || w.welder_id)}
                        </strong>
                      </div>
                      <div>
                        <span>{t("Executieklasse")}</span>
                        <strong>
                          {val(w.execution_class || w.exc || w.exc_class)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {sheet.length > 1 ? (
                    <div className="rpt-short-evidence">
                      <strong>{t("Opgeslagen controlepunten")} · {t("Ontbreekt")}</strong>
                      <span>{t("Voor deze las zijn geen actuele opgeslagen controlepunten gevonden. Het inspectieresultaat is niet vastgesteld.")}</span>
                      <span>{t("Geen foto's gekoppeld aan deze las.")}</span>
                    </div>
                  ) : (
                    <>
                      <div className="rpt-evidence-row">
                        <strong>{t("Fotobewijs")}</strong>
                        {weldPhotos.length ? weldPhotos.map(doc => {
                          const ref = photoRefs.get(doc)!;
                          return <a key={ref.label} href={`#${ref.anchor}`}>{ref.label} · {ceDocumentName(doc)}</a>;
                        }) : <span>{t("Geen foto's gekoppeld aan deze las.")}</span>}
                      </div>
                      <div className="rpt-register-scroll" role="region" aria-label={t("Opgeslagen controlepunten")} tabIndex={0}>
                        <RenderWeldControlsTable weld={w} weldLabel={weldNumber(w)} inspections={inspections}
                          presentations={aggregate.inspection_template_presentations} attachmentRefs={attachmentRefs} />
                      </div>
                    </>
                  )}
                  <CeInspectionHistory weldLabel={weldNumber(w)} inspection={inspection} attachmentRefs={attachmentRefs} />
                </div>
              ))}
              {footer(7 + i, totalPages)}
            </section>
          );
        })
      ) : (
        <section
          className="rpt-page rpt-anchor-offset"
          id="weld-inspections"
          data-print-section="true"
        >
          {header()}
          <div className="rpt-body">
            <h2>{t("5. Inspecties per las")}</h2>
            <p className="rpt-empty">{t("Geen lasinspecties beschikbaar.")}</p>
          </div>
          {footer(7, totalPages)}
        </section>
      )}

      <section
        className="rpt-page rpt-anchor-offset"
        id="photo-evidence"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("6. Fotobewijs")}</h2>
          <p className="rpt-disclaimer">{t("Inline photo previews are included below. Original files remain stored in the WeldInspect Pro attachment system and are linked to the relevant weld and inspectieregistraties.")}</p>
          {photoDocuments.length ? (
            <div className="rpt-photo-grid">
              {photoDocuments.map(d => {
                const ref = photoRefs.get(d)!;
                const linked = photoWelds.get(d)?.join(", ");
                const row = docRecord(d);
                const scope = row.scope || row.linked_scope || row.scope_type;
                const name = ceDocumentName(d);
                return (
                  <div className="rpt-photo-evidence-card" key={ref.label} id={ref.anchor}>
                    <a href={String(row.download_url || ceDocumentSource(d))} target="_blank" rel="noreferrer"
                      aria-label={t("Open originele bijlage") + " · " + name}>
                      <img src={ceDocumentSource(d)} alt={name} loading="eager" />
                    </a>
                    <div>
                      <strong>{ref.label} · {name}</strong>
                      <span>{t("Linked scope:")} {scope ? photoScopeLabel(scope) : linked || "—"}</span>
                      {linked && <span>{t("Lasnummer")} · {linked}</span>}
                      <span>{t("Uploaded:")} {ceDocumentDate(d)}</span>
                      {row.id && <span className="rpt-mono">{t("ID")} · {String(row.id)}</span>}
                      <em>{t("FOTOBEWIJS")}</em>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rpt-empty">{t("Geen fotobewijs beschikbaar.")}</p>
          )}
        </div>
        {footer(photoPage, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="certificates-wps"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("7. Certificaten en WPS-documenten")}</h2>
          {welders.length ? (
            <>
              <h3>{t("Lasserskwalificaties")}</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t("Persoon")}</th>
                    <th>{t("Certificaat")}</th>
                    <th>{t("Toepassing")}</th>
                    <th>{t("Geldig tot")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {welders.map((w, i) => (
                    <tr key={String(w.id || i)}>
                      <td>{val(w.name || w.label)}</td>
                      <td>{val(w.certificate_number || w.code)}</td>
                      <td>{val(w.qualification || w.scope || w.process)}</td>
                      <td>
                        {val(w.valid_until || w.expiry_date || w.expires_at)}
                      </td>
                      <td className={`rpt-status-${documentEvidence(w).tone}`}>
                        {documentEvidence(w).label}{sourceEvidence("welder", w)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {wpsRows.length ? (
            <>
              <h3>{t("WPS-documenten")}</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t("Document")}</th>
                    <th>{t("Type")}</th>
                    <th>{t("Beschrijving")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {wpsRows.map((w, i) => (
                    <tr key={String(w.id || i)}>
                      <td>
                        <strong>{val(w.code || w.name || w.wps_number)}</strong>
                      </td>
                      <td>{t("WPS-document")}</td>
                      <td>
                        {val(w.description || w.process || w.welding_process)}
                      </td>
                      <td className={`rpt-status-${documentEvidence(w).tone}`}>
                        {documentEvidence(w).label}{sourceEvidence("wps", w)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {materials.length ? (
            <>
              <h3>{t("Materiaalcertificaten")}</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t("Materiaal")}</th>
                    <th>{t("Norm")}</th>
                    <th>{t("Kwaliteit")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m, i) => (
                    <tr key={String(m.id || i)}>
                      <td>
                        <strong>
                          {val(m.code || m.name || m.material_name)}
                        </strong>
                        {m.certificate_number ? <div>{t("Certificaat")} · {val(m.certificate_number)}</div> : null}
                      </td>
                      <td>{val(m.standard)}</td>
                      <td>{val(m.name || m.grade)}</td>
                      <td className={`rpt-status-${documentEvidence(m).tone}`}>
                        {documentEvidence(m).label}{sourceEvidence("material", m)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {!welders.length && !wpsRows.length && !materials.length ? (
            <p className="rpt-empty">{t("Geen certificaten of WPS-documenten gekoppeld.")}</p>
          ) : null}
        </div>
        {footer(certificatesPage, totalPages)}
      </section>

      <section
        className="rpt-page rpt-anchor-offset"
        id="attachments-appendix"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("8. Bijlagenregister")}</h2>
          <p className="rpt-disclaimer">{t("Alle gekoppelde foto’s, PDF-bijlagen en overige documenten zijn hieronder geregistreerd. PDF- en overige documentbijlagen krijgen daarnaast een eigen appendixpagina na dit register.")}</p>
          <table className="rpt-table rpt-table-compact">
            <thead>
              <tr>
                <th>{t("ID")}</th>
                <th>{t("Type")}</th>
                <th>{t("Bestandsnaam")}</th>
                <th>{t("Gekoppeld aan")}</th>
                <th>{t("Geüpload")}</th>
                <th>{t("Bijlage")}</th>
              </tr>
            </thead>
            <tbody>
              {documents.length ? (
                documents.map((d, i) => {
                  const isImage = isCeImageDocument(d);
                  return (
                    <tr key={i} id={`register-${appendixLabel(i)}`}>
                      <td className="rpt-mono">{appendixLabel(i)}
                      </td>
                      <td>{ceDocumentTypeLabel(d)}</td>
                      <td>
                        {ceDocumentSource(d) ? (
                          <a
                            href={String(docRecord(d).download_url || ceDocumentSource(d))}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {ceDocumentName(d)}
                          </a>
                        ) : (
                          ceDocumentName(d)
                        )}
                      </td>
                      <td>{ceDocumentScope(d)}</td>
                      <td>{ceDocumentDate(d)}</td>
                      <td>
                        {isImage
                          ? <a href={`#${photoRefs.get(d)!.anchor}`}>{t("Fotobewijs")} · {photoRefs.get(d)!.label}</a>
                          : <a href={`#attachment-${appendixLabel(i)}`}>{t("Document attachment")} · {appendixLabel(i)}</a>}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="rpt-empty">{t("Geen bijlagen")}</td>
                </tr>
              )}
            </tbody>
          </table>

          {documents.length > 0 && <p className="rpt-attachment-note">{copy.attachments}</p>}
        </div>
        {footer(appendixPage, totalPages)}
      </section>

      <RenderCeAttachmentAppendixPages
        documents={documents}
        startPage={attachmentDetailsStartPage}
        totalPages={totalPages}
        header={header}
        footer={footer}
      />

      <section
        className="rpt-page rpt-anchor-offset"
        id="audit-trail"
        data-print-section="true"
      >
        {header()}
        <div className="rpt-body">
          <h2>{t("9. Herkomst en auditspoor")}</h2>
          <table className="rpt-table rpt-meta-table">
            <thead>
              <tr>
                <th>{t("Herkomstgegeven")}</th>
                <th>{t("Waarde")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("Aangemaakt door")}</td>
                <td>{generatedBy}</td>
              </tr>
              <tr>
                <td>{t("Aangemaakt op")}</td>
                <td>{generatedAt}</td>
              </tr>
              <tr>
                <td>{t("Bedrijf / fabrikant")}</td>
                <td>{tenantName}</td>
              </tr>
              <tr>
                <td>{t("Project ID")}</td>
                <td className="rpt-mono">{projectId}</td>
              </tr>
              <tr>
                <td>{t("Rapport-ID")}</td>
                <td className="rpt-mono">{exportId}</td>
              </tr>
              <tr>
                <td>{t("Bronhash")}</td>
                <td className="rpt-mono">{sourceHash}</td>
              </tr>
              <tr>
                <td>{t("Rapportindeling")}</td>
                <td>{t("2026.12.evidence-report.v5")}</td>
              </tr>
              <tr>
                <td>{t("Gegevensbron")}</td>
                <td>{t("Actuele projectbron voor het CE-dossier")}</td>
              </tr>
              <tr>
                <td>{t("Bijlagenverwerking")}</td>
                <td>
                  {documents.length}{t(" total · ")}{photoDocuments.length}{t(" photos ·")}{" "}
                  {documentAppendixRows.length} {t("PDF- en documentbijlagen")}</td>
              </tr>
              <RenderControlsAuditRows
                welds={welds}
                inspections={inspections}
              />
            </tbody>
          </table>

          <h2
            id="approval-release"
            className="rpt-anchor-offset"
            style={{ marginTop: 32 }}
          >{t("10. Beoordeling en vrijgave")}</h2>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>{t("Rol")}</th>
                <th>{t("Naam")}</th>
                <th>{t("Datum")}</th>
                <th>{t("Vastlegging / goedkeuring")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("Aangemaakt door")}</td>
                <td>{generatedBy}</td>
                <td>{fmtDate(generatedAt)}</td>
                <td>{t("Rapport aangemaakt; geen goedkeuring")}</td>
              </tr>
              <tr>
                <td>{t("Beoordeeld door")}</td>
                <td>
                  {evidence.reviewed ? val(evidence.release.reviewed_by) : "—"}
                </td>
                <td>
                  {evidence.reviewed
                    ? fmtDate(String(evidence.release.reviewed_at))
                    : "—"}
                </td>
                <td>
                  {evidence.reviewed
                    ? t("Vastgelegd")
                    : t("Niet vastgesteld voor deze bronversie")}
                </td>
              </tr>
              <tr>
                <td>{t("Vrijgegeven door")}</td>
                <td>
                  {evidence.released ? val(evidence.release.released_by) : "—"}
                </td>
                <td>
                  {evidence.released
                    ? fmtDate(String(evidence.release.released_at))
                    : "—"}
                </td>
                <td>
                  {evidence.released ? t("Vrijgegeven") : t("Niet vrijgegeven")}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="rpt-disclaimer">{t("Dit rapport is aangemaakt met WeldInspect Pro op basis van de actuele projectbron. De gegevens komen uit geregistreerde lassen, inspecties, documenten en stamgegevens bij dit project.")}</p>
        </div>
        {footer(auditPage, totalPages)}
      </section>
      </>
      )}
    </div>
  );
}
