import { useState } from "react";
import { Link } from "react-router-dom";
import { t, useLanguage } from "@/i18n";
import type { ProjectSourceKind } from "@/api/projectSources";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InspectionStatus, fileLabel } from "@/features/mobile/WorkflowUI";
import { documentEvidence, inspectionOutcomeForWeld } from "./reportEvidence";

type Row = Record<string, unknown>;
export type ReportSection = {
  key: "welds" | "inspections" | "attachments" | "materials" | "wps" | "welders";
  title: string;
  to: string;
};
type Props = {
  section: ReportSection;
  rows: Row[];
  inspections: Row[];
  loaded: boolean;
  writable: boolean;
  busy: boolean;
  onManage: (kind: ProjectSourceKind) => void;
};

/** Closed evidence sections do no per-row work; large sections remain paginated. */
export function ReportEvidenceSection({ section, rows, inspections, loaded, writable, busy, onManage }: Props) {
  useLanguage();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const currentPage = Math.min(page, pages);
  const visible = expanded ? rows.slice((currentPage - 1) * 20, currentPage * 20) : [];
  const kind = section.key === "wps" || section.key === "materials" || section.key === "welders" ? section.key : null;
  function itemName(row: Row) {
    return section.key === "attachments" ? fileLabel(row) : String(row.name || row.label || row.weld_number || row.weld_no || row.code || row.title || row.method || row.id || t("Onderdeel"));
  }
  return (
    <Card className="wi-report-source-card">
      <div className="wi-report-source-heading"><h2>{section.title}</h2><Badge>{loaded ? t("{value0} gekoppeld", { value0: rows.length }) : t("Onbekend")}</Badge></div>
      <details className="wi-details" onToggle={(event) => setExpanded(event.currentTarget.open)}>
        <summary>{t("Gekoppelde onderdelen bekijken")}</summary>
        {expanded ? visible.length ? <>
          <div className="wi-stack">{visible.map((row, index) => {
            const evidence = documentEvidence(row);
            return <div className="wi-file-row" key={String(row.id || index)}><span><strong>{itemName(row)}</strong>{row.valid_until ? <small className="wi-muted">{t("· geldig t/m ")}{String(row.valid_until)}</small> : null}</span>
              {section.key === "welds" ? <InspectionStatus value={inspectionOutcomeForWeld(row, inspections)} /> : section.key === "inspections" ? <InspectionStatus value={row.overall_status || row.result || row.status} /> : <Badge tone={evidence.verified ? "success" : evidence.tone === "red" ? "danger" : "neutral"}>{evidence.label}</Badge>}
            </div>;
          })}</div>
          {pages > 1 ? <div className="wi-pagination"><Button variant="ghost" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{t("Vorige")}</Button><span>{currentPage} / {pages}</span><Button variant="ghost" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>{t("Volgende")}</Button></div> : null}
        </> : <p className="wi-muted">{t("Nog geen gekoppelde onderdelen.")}</p> : null}
      </details>
      <div className="wi-report-source-actions"><Link to={section.to}>{t("Open ")}{section.title.toLowerCase()}</Link>
        {writable && kind ? <Button variant="secondary" disabled={busy} onClick={() => onManage(kind)}>{t("Koppelingen beheren")}</Button> : null}
      </div>
    </Card>
  );
}
