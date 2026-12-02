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
import {
  dossierPayloadFromAggregate,
  attachmentsAsCeDocuments,
} from "@/utils/ceAggregateView";
import {
  normalizeChecklist,
  summarizeChecklist,
  projectTitle,
  projectCode,
  projectClient,
  normalizeApiError,
} from "@/features/mobile/mobile-utils";
import { useSession } from "@/app/session/SessionContext";
import {
  RenderControlsAuditRows,
  RenderInspectionCompletenessRow,
  RenderWeldControlsTable,
  controlRowsLabel,
} from "@/features/ce-dossier/ceReportInspectionControls";
import {
  RenderCeAttachmentAppendixPages,
  ceDocumentDate,
  ceDocumentMime,
  ceDocumentName,
  ceDocumentScope,
  ceDocumentSource,
  ceDocumentTypeLabel,
  isCeImageDocument,
  isCePdfDocument,
  nonImageAppendixDocuments,
} from "@/features/ce-dossier/CeReportAttachmentAppendixPages";
import type { CeDocument, Project } from "@/types/domain";
import {
  documentEvidence,
  inspectionOutcomeForWeld,
  reportEvidence,
  sourceHash as actualSourceHash,
} from "./reportEvidence";
import { inspectionResultLabel } from "@/features/welds/inspectionEvidence";
import "./ce-report-print.css";
import "./ce-report-print-parity.css";
import "./ce-report-print-cover-fix.css";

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
  const label = resultLabel(v);
  if (label === "Conform") return "rpt-status-green";
  if (label === "Niet conform") return "rpt-status-red";
  return "rpt-status-blue";
}

const STANDARDS = [
  {
    code: "EN 1090-1",
    purpose: "CE marking framework",
    evidence: "Project compliance summary",
  },
  {
    code: "EN 1090-2",
    purpose: "Execution class and traceability",
    evidence: "Weld register, materials, WPS",
  },
  {
    code: "ISO 3834-2",
    purpose: "Welding quality requirements",
    evidence: "WPS/WPQR, coordinator evidence",
  },
  {
    code: "ISO 5817",
    purpose: "Weld acceptance levels",
    evidence: "Weld/NDT result status",
  },
  {
    code: "ISO 17637",
    purpose: "Visual testing",
    evidence: "Inspection records and photos",
  },
  {
    code: "ISO 9606-1",
    purpose: "Welder qualification",
    evidence: "Welder certificates",
  },
  {
    code: "ISO 15609 / 15614",
    purpose: "WPS / WPQR",
    evidence: "Procedure references",
  },
  {
    code: "EN 10204",
    purpose: "Material traceability",
    evidence: "Material certificate register",
  },
];

const TOC_ITEMS = [
  { id: "project-summary", label: "Project en inspectieresultaten" },
  { id: "applicable-standards", label: "Normverwijzingen" },
  { id: "dossier-checklist", label: "Volledigheid dossier" },
  { id: "weld-register", label: "Lasregister" },
  { id: "weld-inspections", label: "Inspecties per las" },
  { id: "photo-evidence", label: "Fotobewijs" },
  { id: "certificates-wps", label: "Certificaten en WPS-documenten" },
  { id: "attachments-appendix", label: "Bijlagenregister" },
  { id: "document-attachments", label: "PDF- en documentbijlagen" },
  { id: "audit-trail", label: "Herkomst en auditspoor" },
  { id: "approval-release", label: "Beoordeling en vrijgave" },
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
  return (
    sameId(row.weld_id, weld.id) ||
    sameId(row.weldId, weld.id) ||
    sameId(row.linked_weld_id, weld.id) ||
    sameId(row.entity_id, weld.id) ||
    sameId(row.object_id, weld.id) ||
    (String(row.scope_type || row.scope || "").toLowerCase() === "weld" &&
      sameId(row.scope_id, weld.id)) ||
    sameId(row.weld_number, number) ||
    sameId(row.weld_no, number) ||
    sameId(row.weld, number)
  );
}

function photosForWeld(weld: R, documents: CeDocument[]) {
  return documents.filter(
    (document) =>
      isCeImageDocument(document) && documentMatchesWeld(document, weld),
  );
}

async function waitForReportAssets() {
  const root = document.querySelector(".rpt-page-wrap");
  const images = Array.from(root?.querySelectorAll("img") || []);
  const frames = Array.from(root?.querySelectorAll("iframe") || []);
  const objects = Array.from(root?.querySelectorAll("object") || []);

  await Promise.all(
    images.map((img) => {
      if (img.complete)
        return img.naturalWidth > 0
          ? Promise.resolve()
          : Promise.reject(
              new Error(
                `Rapportafbeelding kon niet worden geladen: ${img.alt || "image"}`,
              ),
            );
      return new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () =>
            reject(
              new Error(
                "Niet alle rapportafbeeldingen zijn beschikbaar. Laad opnieuw voordat je afdrukt.",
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
                `Rapportafbeelding kon niet worden geladen: ${img.alt || "image"}`,
              ),
            );
          },
          { once: true },
        );
      });
    }),
  );

  await Promise.all(
    frames.map(
      (frame) =>
        new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          frame.onload = finish;
          frame.onerror = finish;
          window.setTimeout(finish, 2200);
        }),
    ),
  );

  await Promise.all(
    objects.map(
      (objectEl) =>
        new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          objectEl.onload = finish;
          objectEl.onerror = finish;
          window.setTimeout(finish, 2200);
        }),
    ),
  );

  if (
    document.querySelector(".rpt-page-wrap") === root &&
    document.documentElement.getAttribute("data-ce-report-blocked") !== "1"
  )
    document.documentElement.setAttribute("data-ce-report-ready", "1");
}

export function CeReportPrintPage() {
  const { projectId = "" } = useParams();
  const support = useSupportReadScope();
  if (support)
    return (
      <main className="wi-page" data-ce-report-blocked="true">
        <h1>Rapportvoorbeeld</h1>
        <p>Rapportexport valt buiten deze meekijksessie.</p>
        <Link to={`/projecten/${projectId}/overzicht`}>
          Terug naar het project
        </Link>
      </main>
    );
  return <ReportPrintDocument key={projectId} />;
}
function ReportPrintDocument() {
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
        "De rapportbron hoort niet bij het geselecteerde project.",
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
        throw new Error(`De rapportbron is onvolledig: ${key} ontbreekt.`);
    }
    if (
      review.project_id !== projectId ||
      actualSourceHash(agg as unknown as R) !== review.source_hash
    )
      throw new Error(
        "De bron is gewijzigd of de rapporthash ontbreekt. Laad de actuele rapportbron opnieuw.",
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
              "De rapportbron kon niet worden geladen. Afdrukken blijft geblokkeerd totdat de bron beschikbaar is.",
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
              "Niet alle rapportbestanden zijn geladen. Probeer opnieuw voordat je afdrukt.",
            ),
          );
        });
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, [loading, error, aggregate]);

  const printReport = useCallback(async () => {
    if (loading || error || assetError || !aggregate) return;
    try {
      await waitForReportAssets();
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
          "Niet alle rapportbestanden zijn geladen. Probeer opnieuw voordat je afdrukt.",
        ),
      );
    }
  }, [loading, error, assetError, aggregate]);

  const checklist = useMemo(
    () => normalizeChecklist(payload?.checklist),
    [payload],
  );
  const summary = useMemo(() => summarizeChecklist(checklist), [checklist]);
  const score = Math.max(
    0,
    Math.min(
      100,
      Number(
        payload?.score ??
          (summary.total ? pct(summary.complete, summary.total) : 0),
      ),
    ),
  );

  const welds = useMemo(() => (aggregate?.welds || []) as R[], [aggregate]);
  const inspections = useMemo(
    () => (aggregate?.inspections || []) as R[],
    [aggregate],
  );
  const materials = useMemo(
    () => (aggregate?.materials || []) as R[],
    [aggregate],
  );
  const wpsRows = useMemo(() => (aggregate?.wps || []) as R[], [aggregate]);
  const welders = useMemo(() => (aggregate?.welders || []) as R[], [aggregate]);
  const photoDocuments = useMemo(
    () => documents.filter(isCeImageDocument),
    [documents],
  );
  const documentAppendixRows = useMemo(
    () => nonImageAppendixDocuments(documents),
    [documents],
  );

  const detailedWeldPageCount = Math.max(welds.length, 1);
  const photoPage = 7 + detailedWeldPageCount;
  const certificatesPage = photoPage + 1;
  const appendixPage = photoPage + 2;
  const attachmentDetailsStartPage = appendixPage + 1;
  const auditPage = attachmentDetailsStartPage + documentAppendixRows.length;
  const totalPages = auditPage;

  const exportId = useMemo(
    () => crypto.randomUUID?.() || `rpt-${Date.now()}`,
    [],
  );
  const generatedBy = session?.user?.email || "system";
  const projName = project ? projectTitle(project) : "Project";
  const projCode = project ? projectCode(project) : projectId;
  const projClient = project
    ? projectClient(project)
    : firstString(
        companySettings,
        ["company_name", "name", "tenant_name"],
        "—",
      );
  const projExc = firstString(
    project as R | null,
    ["execution_class", "executieklasse", "exc_class"],
    "Executieklasse niet aangeleverd",
  );
  const tenantName = firstString(
    companySettings,
    [
      "display_name",
      "company_name",
      "legal_name",
      "name",
      "tenant_name",
      "manufacturer_name",
    ],
    projClient,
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
  const acceptanceLevel = firstString(
    payload,
    ["acceptance_level", "acceptanceLevel", "quality_level", "qualityLevel"],
    "Niet vastgelegd in de projectbron",
  );
  const evidence = reportEvidence((aggregate || {}) as unknown as R);
  const sourceHash = evidence.sourceHash || "Niet aangeleverd";
  const reportStatusClass = `rpt-status-${evidence.tone}`;
  const normLine = `EN 1090 · ISO 3834 · ISO 5817 · Onderbouwing lasinspecties`;

  function header() {
    return (
      <div className="rpt-header rpt-brand-header">
        <div className="rpt-header-left">
          <div className="rpt-product-logo" aria-label="WeldInspect Pro logo">
            <span className="rpt-product-logo-title">
              WeldInspect <b>PRO</b>
            </span>
            <small>Platform voor lasinspectie en dossierbeheer</small>
          </div>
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
            <img src={tenantLogo} alt={`${tenantName} logo`} />
          ) : (
            <strong>{tenantName}</strong>
          )}
          <small>Bedrijfslogo</small>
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
        <span>
          Export ID {exportId.slice(0, 8)}… ·{" "}
          {generatedAt.slice(0, 16).replace("T", " ")} · Enterprise
          rapportindeling R01 · Pagina {pageNum} van {totalPagesCount}
        </span>
      </div>
    );
  }

  if (loading) return <div className="rpt-loading">Rapport laden…</div>;
  if (error || !aggregate)
    return (
      <div className="rpt-loading rpt-error" role="alert">
        <p>{error || "De rapportbron is niet beschikbaar."}</p>
        <p>Er is geen rapport aangemaakt.</p>
        <button type="button" onClick={() => setReloadId((value) => value + 1)}>
          Opnieuw laden
        </button>
      </div>
    );

  const checklistRows = [
    {
      label: "Projectgegevens",
      status: project ? "Aanwezig" : "Ontbreekt",
      detail: "Projectbron geladen; volledigheid is geen goedkeuring.",
    },
    {
      label: "WPS references",
      status: wpsRows.length ? "Aanwezig" : "Ontbreekt",
      detail: `${wpsRows.length} WPS references; see individual approval status.`,
    },
    {
      label: "Material traceability references",
      status: materials.length ? "Aanwezig" : "Ontbreekt",
      detail: `${materials.length} material references; see individual approval status.`,
    },
    {
      label: "Inspection coverage",
      status:
        evidence.inspected === evidence.total && evidence.total > 0
          ? "Vastgelegd"
          : "Onvolledig",
      detail: `${evidence.inspected}/${evidence.total} welds have a current assessed inspection; ${evidence.nonconform} non-compliant.`,
    },
    {
      label: "Photos available",
      status: photoDocuments.length ? "Aanwezig" : "Ontbreekt",
      detail: `${photoDocuments.length} photo evidence items`,
    },
    {
      label: "Attachments available",
      status: documents.length ? "Aanwezig" : "Ontbreekt",
      detail: `${documents.length} attachment records`,
    },
    {
      label: "Documentbijlagen",
      status: documentAppendixRows.length ? "Aanwezig" : "Geen documenten",
      detail: `${documentAppendixRows.length} PDF/other document appendix entries`,
    },
    {
      label: "Beoordeling en vrijgave",
      status: evidence.released ? "Vrijgegeven" : "Niet vrijgegeven",
      detail: evidence.released
        ? "De vastgelegde beoordeling en vrijgave horen bij deze bronhash."
        : "Voor deze bronversie is geen formele vrijgave vastgesteld. Dit rapport is een concept.",
    },
  ];

  return (
    <div className="rpt-page-wrap">
      <button
        type="button"
        className="rpt-print-btn"
        disabled={Boolean(assetError)}
        onClick={() => void printReport()}
      >
        ⎙{" "}
        {evidence.released
          ? "Afdrukken / PDF opslaan"
          : "Concept afdrukken / PDF opslaan"}
      </button>
      {assetError ? (
        <div role="alert" className="rpt-error">
          <p>{assetError}</p>
          <button
            type="button"
            onClick={() => setReloadId((value) => value + 1)}
          >
            Opnieuw laden
          </button>
        </div>
      ) : null}

      <section className="rpt-page rpt-cover" data-print-section="true">
        {header()}
        <div className="rpt-cover-body">
          <h1>Lasinspectie- en CE-rapport</h1>
          <p className="rpt-cover-norms">
            EN 1090 · ISO 3834 · ISO 5817 · ISO 17637 · ISO 9606-1 · EN 10204
          </p>
          <div className="rpt-cover-status">
            <span className={`rpt-pill ${reportStatusClass}`}>
              {evidence.label.toUpperCase()}
            </span>
            <span className="rpt-pill rpt-pill-outline">{projExc}</span>
          </div>
          <div className="rpt-cover-grid">
            <div>
              <span>PROJECT</span>
              <strong>{projName}</strong>
              <small>Projectnummer {projCode}</small>
            </div>
            <div>
              <span>OPDRACHTGEVER</span>
              <strong>{projClient}</strong>
              <small>{tenantName}</small>
            </div>
            <div>
              <span>VOLLEDIGHEID</span>
              <strong>{score}%</strong>
              <small>
                Volledigheid; vrijgave wordt afzonderlijk beoordeeld
              </small>
            </div>
          </div>
          <table className="rpt-table rpt-meta-table">
            <thead>
              <tr>
                <th>Projectgegeven</th>
                <th>Waarde</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Projectnaam</td>
                <td>{projName}</td>
              </tr>
              <tr>
                <td>Projectnummer</td>
                <td>{projCode}</td>
              </tr>
              <tr>
                <td>Opdrachtgever / bedrijf</td>
                <td>{projClient}</td>
              </tr>
              <tr>
                <td>Bedrijf / fabrikant</td>
                <td>{tenantName}</td>
              </tr>
              <tr>
                <td>Adres / contact</td>
                <td>{tenantContact}</td>
              </tr>
              <tr>
                <td>Executieklasse</td>
                <td>{projExc}</td>
              </tr>
              <tr>
                <td>Acceptatieniveau</td>
                <td>{acceptanceLevel}</td>
              </tr>
              <tr>
                <td>Aangemaakt door</td>
                <td>{generatedBy}</td>
              </tr>
              <tr>
                <td>Bronhash</td>
                <td className="rpt-mono">{sourceHash}</td>
              </tr>
              <tr>
                <td>Rapport-ID</td>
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
          <h2>Inhoudsopgave</h2>
          <ol className="rpt-toc">
            {TOC_ITEMS.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`}>{item.label}</a>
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
          <h2>1. Project en inspectieresultaten</h2>
          <div className="rpt-kpi-grid">
            <div className="rpt-kpi">
              <span>DOSSIERSTATUS</span>
              <strong className={reportStatusClass}>{evidence.label}</strong>
              <small>Gebaseerd op vastgelegde inspecties en vrijgave</small>
            </div>
            <div className="rpt-kpi">
              <span>DOSSIER</span>
              <strong>{score}%</strong>
              <small>{100 - score}% nog aan te vullen</small>
            </div>
            <div className="rpt-kpi">
              <span>LASSEN</span>
              <strong>{welds.length}</strong>
              <small>{inspections.length} inspectieregistraties</small>
            </div>
            <div className="rpt-kpi">
              <span>BIJLAGEN</span>
              <strong>{documents.length}</strong>
              <small>
                {photoDocuments.length} photos · {documentAppendixRows.length}{" "}
                documents
              </small>
            </div>
          </div>
          <div className="rpt-score-bar-row">
            <div>
              <span>Volledigheid</span>
              <div className="rpt-score-bar">
                <span style={{ width: `${score}%` }} />
              </div>
              <strong>{score}%</strong>
            </div>
            <div>
              <span>Inspecties</span>
              <div className="rpt-score-bar">
                <span
                  style={{
                    width: `${pct(evidence.inspected, evidence.total)}%`,
                  }}
                />
              </div>
              <strong>{pct(evidence.inspected, evidence.total)}%</strong>
            </div>
          </div>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Onderdeel</th>
                <th>Status</th>
                <th>Toelichting</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Dossierstatus</td>
                <td className={reportStatusClass}>{evidence.label}</td>
                <td>
                  Een volledigheidspercentage verleent geen goedkeuring of
                  vrijgave
                </td>
              </tr>
              <tr>
                <td>Geregistreerde lassen</td>
                <td>{welds.length}</td>
                <td>{welds.length} weld records</td>
              </tr>
              <tr>
                <td>Inspectieregistraties</td>
                <td>{inspections.length}</td>
                <td>{inspections.length} inspectieregistraties linked</td>
              </tr>
              <tr>
                <td>Fotobewijs</td>
                <td
                  className={
                    photoDocuments.length
                      ? "rpt-status-green"
                      : "rpt-status-red"
                  }
                >
                  {photoDocuments.length ? "Aanwezig" : "Ontbreekt"}
                </td>
                <td>{photoDocuments.length} linked inspection photos</td>
              </tr>
              <tr>
                <td>PDF- en documentbijlagen</td>
                <td
                  className={
                    documentAppendixRows.length
                      ? "rpt-status-green"
                      : "rpt-status-blue"
                  }
                >
                  {documentAppendixRows.length
                    ? "Included"
                    : "Geen aanvullende documenten"}
                </td>
                <td>
                  {documentAppendixRows.length} non-image attachments in
                  register and appendix pages
                </td>
              </tr>
              <tr>
                <td>Totaal bijlagen</td>
                <td
                  className={
                    documents.length ? "rpt-status-green" : "rpt-status-red"
                  }
                >
                  {documents.length ? "Aanwezig" : "Ontbreekt"}
                </td>
                <td>
                  {documents.length} linked documents, certificates and photos
                </td>
              </tr>
              <tr>
                <td>Lassers</td>
                <td>{welders.length}</td>
                <td>
                  {welders.length} welder records linked; approval listed below
                </td>
              </tr>
              <tr>
                <td>WPS</td>
                <td>{wpsRows.length}</td>
                <td>{wpsRows.length} welding procedure specifications</td>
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
          <h2>2. Normverwijzingen</h2>
          <p>
            The standards below are reference topics. Confirm applicability and
            edition against the approved project basis.
          </p>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Norm</th>
                <th>Doel</th>
                <th>Onderbouwing in dossier</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {STANDARDS.map((std) => (
                <tr key={std.code}>
                  <td>
                    <strong>{std.code}</strong>
                  </td>
                  <td>{std.purpose}</td>
                  <td>{std.evidence}</td>
                  <td className="rpt-status-blue">
                    Toepasselijkheid op dit project niet vastgesteld
                  </td>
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
          <h2>3. Volledigheid dossier</h2>
          <div className="rpt-checklist-score">
            Volledigheid dossier <strong>{score}%</strong>
          </div>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Controleonderdeel</th>
                <th>Status</th>
                <th>Toelichting</th>
              </tr>
            </thead>
            <tbody>
              {checklistRows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td
                    className={
                      row.status === "Vrijgegeven"
                        ? "rpt-status-green"
                        : row.status === "Ontbreekt" ||
                            row.status === "Onvolledig"
                          ? "rpt-status-red"
                          : "rpt-status-blue"
                    }
                  >
                    {row.status}
                  </td>
                  <td>{row.detail}</td>
                </tr>
              ))}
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
          <h2>4. Lasregister</h2>
          <table className="rpt-table rpt-table-compact">
            <thead>
              <tr>
                <th>Lasnummer</th>
                <th>Locatie</th>
                <th>Lasmethode</th>
                <th>Materiaal</th>
                <th>WPS</th>
                <th>Lasser</th>
                <th>Resultaat</th>
                <th>Controlepunten</th>
                <th>Foto’s</th>
              </tr>
            </thead>
            <tbody>
              {welds.length ? (
                welds.map((w, i) => {
                  const weldPhotos = photosForWeld(w, documents);
                  return (
                    <tr key={String(w.id || i)}>
                      <td>
                        <strong>
                          {val(w.weld_number || w.weld_no || w.code)}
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
                        className={resultClass(
                          inspectionOutcomeForWeld(w, inspections),
                        )}
                      >
                        {resultLabel(inspectionOutcomeForWeld(w, inspections))}
                      </td>
                      <td
                        className={
                          controlRowsLabel(w, inspections) === "Ontbreekt"
                            ? "rpt-status-red"
                            : "rpt-status-green"
                        }
                      >
                        {controlRowsLabel(w, inspections)}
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
                  <td colSpan={9} className="rpt-empty">
                    Geen lassen geregistreerd
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {footer(6, totalPages)}
      </section>

      {welds.length ? (
        welds.map((w, i) => {
          const weldPhotos = photosForWeld(w, documents);
          return (
            <section
              className="rpt-page rpt-anchor-offset"
              id={i === 0 ? "weld-inspections" : undefined}
              data-print-section="true"
              key={String(w.id || i)}
            >
              {header()}
              <div className="rpt-body">
                <h2>
                  5.{i + 1}. Detailed weld inspection —{" "}
                  {val(w.weld_number || w.weld_no || w.code)}
                </h2>
                <div className="rpt-inspection-card">
                  <div className="rpt-inspection-head">
                    <strong>
                      Weld inspection —{" "}
                      {val(w.weld_number || w.weld_no || w.code)}
                    </strong>
                    <span
                      className={`rpt-pill-sm ${resultClass(inspectionOutcomeForWeld(w, inspections))}`}
                    >
                      {resultLabel(
                        inspectionOutcomeForWeld(w, inspections),
                      ).toUpperCase()}
                    </span>
                  </div>
                  <div className="rpt-inspection-grid">
                    <div>
                      <span>Locatie</span>
                      <strong>{val(w.location)}</strong>
                    </div>
                    <div>
                      <span>Onderdeel</span>
                      <strong>{val(w.assembly || w.assembly_name)}</strong>
                    </div>
                    <div>
                      <span>Lasmethode</span>
                      <strong>{val(w.process || w.welding_process)}</strong>
                    </div>
                    <div>
                      <span>Materiaal</span>
                      <strong>
                        {val(w.material || w.material_name || w.material_grade)}
                      </strong>
                    </div>
                    <div>
                      <span>Dikte</span>
                      <strong>
                        {val(w.thickness || w.material_thickness)}
                      </strong>
                    </div>
                    <div>
                      <span>WPS</span>
                      <strong>{val(w.wps || w.wps_number || w.wps_id)}</strong>
                    </div>
                    <div>
                      <span>Lasser(s)</span>
                      <strong>
                        {val(w.welder_name || w.welders || w.welder_id)}
                      </strong>
                    </div>
                    <div>
                      <span>Executieklasse</span>
                      <strong>
                        {val(w.execution_class || w.exc || w.exc_class)}
                      </strong>
                    </div>
                  </div>
                </div>

                <h3>Opgeslagen controlepunten</h3>
                <RenderWeldControlsTable weld={w} inspections={inspections} />

                <h3>Foto's per las / photos for this weld</h3>
                {weldPhotos.length ? (
                  <div className="rpt-photo-grid">
                    {weldPhotos.map((d, photoIndex) => (
                      <div
                        className="rpt-photo-evidence-card"
                        key={`weld-photo-${String(docRecord(d).id || `${i}-${photoIndex}`)}`}
                      >
                        <img
                          src={ceDocumentSource(d)}
                          alt={ceDocumentName(d)}
                          loading="eager"
                        />
                        <div>
                          <strong>{ceDocumentName(d)}</strong>
                          <span>
                            Linked scope:{" "}
                            {val(
                              docRecord(d).scope ||
                                docRecord(d).linked_scope ||
                                val(w.weld_number || w.weld_no || w.code),
                            )}
                          </span>
                          <span>
                            Uploaded:{" "}
                            {val(
                              docRecord(d).uploaded_at ||
                                docRecord(d).created_at ||
                                docRecord(d).date,
                              "—",
                            )}
                          </span>
                          <em>FOTOBEWIJS</em>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rpt-empty">
                    Geen foto's gekoppeld aan deze las.
                  </p>
                )}
              </div>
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
            <h2>5. Inspecties per las</h2>
            <p className="rpt-empty">Geen lasinspecties beschikbaar.</p>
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
          <h2>6. Fotobewijs</h2>
          <p className="rpt-disclaimer">
            Inline photo previews are included below. Original files remain
            stored in the WeldInspect Pro attachment system and are linked to
            the relevant weld and inspectieregistraties.
          </p>
          {photoDocuments.length ? (
            <div className="rpt-photo-grid">
              {photoDocuments.map((d, i) => (
                <div
                  className="rpt-photo-evidence-card"
                  key={`photo-${String(docRecord(d).id || i)}`}
                >
                  <img
                    src={ceDocumentSource(d)}
                    alt={ceDocumentName(d)}
                    loading="eager"
                  />
                  <div>
                    <strong>Photo evidence {i + 1}</strong>
                    <span>
                      Linked scope:{" "}
                      {val(
                        docRecord(d).scope ||
                          docRecord(d).linked_scope ||
                          "weld / inspection",
                      )}
                    </span>
                    <span>
                      Uploaded:{" "}
                      {val(
                        docRecord(d).uploaded_at ||
                          docRecord(d).created_at ||
                          docRecord(d).date,
                        "—",
                      )}
                    </span>
                    <em>FOTOBEWIJS</em>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rpt-empty">Geen fotobewijs beschikbaar.</p>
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
          <h2>7. Certificaten en WPS-documenten</h2>
          {welders.length ? (
            <>
              <h3>Lasserskwalificaties</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>Persoon</th>
                    <th>Certificaat</th>
                    <th>Toepassing</th>
                    <th>Geldig tot</th>
                    <th>Status</th>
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
                        {documentEvidence(w).label}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {wpsRows.length ? (
            <>
              <h3>WPS-documenten</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Type</th>
                    <th>Beschrijving</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {wpsRows.map((w, i) => (
                    <tr key={String(w.id || i)}>
                      <td>
                        <strong>{val(w.code || w.name || w.wps_number)}</strong>
                      </td>
                      <td>WPS-document</td>
                      <td>
                        {val(w.description || w.process || w.welding_process)}
                      </td>
                      <td className={`rpt-status-${documentEvidence(w).tone}`}>
                        {documentEvidence(w).label}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {materials.length ? (
            <>
              <h3>Materiaalcertificaten</h3>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>Materiaal</th>
                    <th>Norm</th>
                    <th>Kwaliteit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m, i) => (
                    <tr key={String(m.id || i)}>
                      <td>
                        <strong>
                          {val(m.code || m.name || m.material_name)}
                        </strong>
                      </td>
                      <td>{val(m.standard)}</td>
                      <td>{val(m.grade)}</td>
                      <td className={`rpt-status-${documentEvidence(m).tone}`}>
                        {documentEvidence(m).label}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {!welders.length && !wpsRows.length && !materials.length ? (
            <p className="rpt-empty">
              Geen certificaten of WPS-documenten gekoppeld.
            </p>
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
          <h2>8. Bijlagenregister</h2>
          <p className="rpt-disclaimer">
            Alle gekoppelde foto’s, PDF-bijlagen en overige documenten zijn
            hieronder geregistreerd. PDF- en overige documentbijlagen krijgen
            daarnaast een eigen appendixpagina na dit register.
          </p>
          <table className="rpt-table rpt-table-compact">
            <thead>
              <tr>
                <th>ID</th>
                <th>Type</th>
                <th>Bestandsnaam</th>
                <th>Gekoppeld aan</th>
                <th>Geüpload</th>
                <th>Bijlage</th>
              </tr>
            </thead>
            <tbody>
              {documents.length ? (
                documents.map((d, i) => {
                  const isImage = isCeImageDocument(d);
                  const docAppendixIndex = documentAppendixRows.findIndex(
                    (row) =>
                      String(docRecord(row).id || ceDocumentName(row)) ===
                      String(docRecord(d).id || ceDocumentName(d)),
                  );
                  return (
                    <tr key={String(docRecord(d).id || i)}>
                      <td className="rpt-mono">
                        APP-{String(i + 1).padStart(3, "0")}
                      </td>
                      <td>{ceDocumentTypeLabel(d)}</td>
                      <td>
                        {ceDocumentSource(d) ? (
                          <a
                            href={ceDocumentSource(d)}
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
                          ? "Photo evidence section"
                          : `Document page ${docAppendixIndex >= 0 ? docAppendixIndex + 1 : "—"}`}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="rpt-empty">
                    Geen bijlagen
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {documents.length ? (
            <div className="rpt-attachment-preview-list">
              {documents.slice(0, 8).map((d, i) => {
                const src = ceDocumentSource(d);
                const name = ceDocumentName(d);
                const mime =
                  ceDocumentMime(d) || val(docRecord(d).category, "Document");
                const image = isCeImageDocument(d);
                const pdf = isCePdfDocument(d);

                return (
                  <div
                    className="rpt-attachment-card"
                    key={`preview-${String(docRecord(d).id || i)}`}
                  >
                    <div className="rpt-attachment-card-head">
                      <strong>
                        APP-{String(i + 1).padStart(3, "0")} · {name}
                      </strong>
                      <span>{mime}</span>
                    </div>
                    {image && src ? (
                      <img
                        className="rpt-attachment-image"
                        src={src}
                        alt={name}
                        loading="eager"
                      />
                    ) : null}
                    {pdf && src ? (
                      <p className="rpt-attachment-note">
                        PDF-bijlage is volledig opgenomen als eigen
                        appendixpagina na dit register:{" "}
                        <a href={src} target="_blank" rel="noreferrer">
                          open origineel
                        </a>
                        .
                      </p>
                    ) : null}
                    {!image && !pdf ? (
                      <p className="rpt-attachment-note">
                        Documentbijlage is opgenomen als eigen
                        appendixpagina/registerregel
                        {src ? (
                          <>
                            :{" "}
                            <a href={src} target="_blank" rel="noreferrer">
                              {" "}
                              open file
                            </a>
                          </>
                        ) : null}
                        .
                      </p>
                    ) : null}
                  </div>
                );
              })}
              {documents.length > 8 ? (
                <p className="rpt-more">
                  +{documents.length - 8} additional attachments included in the
                  register and appendix pages.
                </p>
              ) : null}
            </div>
          ) : null}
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
          <h2>9. Herkomst en auditspoor</h2>
          <table className="rpt-table rpt-meta-table">
            <thead>
              <tr>
                <th>Herkomstgegeven</th>
                <th>Waarde</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Aangemaakt door</td>
                <td>{generatedBy}</td>
              </tr>
              <tr>
                <td>Aangemaakt op</td>
                <td>{generatedAt}</td>
              </tr>
              <tr>
                <td>Bedrijf / fabrikant</td>
                <td>{tenantName}</td>
              </tr>
              <tr>
                <td>Project ID</td>
                <td className="rpt-mono">{projectId}</td>
              </tr>
              <tr>
                <td>Rapport-ID</td>
                <td className="rpt-mono">{exportId}</td>
              </tr>
              <tr>
                <td>Bronhash</td>
                <td className="rpt-mono">{sourceHash}</td>
              </tr>
              <tr>
                <td>Rapportindeling</td>
                <td>2026.12.evidence-report.v5</td>
              </tr>
              <tr>
                <td>Gegevensbron</td>
                <td>Actuele projectbron voor het CE-dossier</td>
              </tr>
              <tr>
                <td>Bijlagenverwerking</td>
                <td>
                  {documents.length} total · {photoDocuments.length} photos ·{" "}
                  {documentAppendixRows.length} PDF/other document appendix
                  pages
                </td>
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
          >
            10. Beoordeling en vrijgave
          </h2>
          <table className="rpt-table">
            <thead>
              <tr>
                <th>Rol</th>
                <th>Naam</th>
                <th>Datum</th>
                <th>Vastlegging / goedkeuring</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Aangemaakt door</td>
                <td>{generatedBy}</td>
                <td>{fmtDate(generatedAt)}</td>
                <td>Rapport aangemaakt; geen goedkeuring</td>
              </tr>
              <tr>
                <td>Beoordeeld door</td>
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
                    ? "Vastgelegd"
                    : "Niet vastgesteld voor deze bronversie"}
                </td>
              </tr>
              <tr>
                <td>Vrijgegeven door</td>
                <td>
                  {evidence.released ? val(evidence.release.released_by) : "—"}
                </td>
                <td>
                  {evidence.released
                    ? fmtDate(String(evidence.release.released_at))
                    : "—"}
                </td>
                <td>
                  {evidence.released ? "Vrijgegeven" : "Niet vrijgegeven"}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="rpt-disclaimer">
            Dit rapport is aangemaakt met WeldInspect Pro op basis van de
            actuele projectbron. De gegevens komen uit geregistreerde lassen,
            inspecties, documenten en stamgegevens bij dit project.
          </p>
        </div>
        {footer(auditPage, totalPages)}
      </section>
    </div>
  );
}
