import { FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { t, useLanguage } from "@/i18n";
import type { DossierReview } from "@/api/workflow";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { DetailList, dateTime } from "@/features/mobile/WorkflowUI";
import type { reportInspectionSummary } from "./reportWorkflowModel";

type Props = {
  projectId: string;
  projectName: string;
  clientName: string;
  review: DossierReview;
  summary: ReturnType<typeof reportInspectionSummary>;
  released: boolean;
  sourceReady: boolean;
};

/** A lightweight live summary; opening the full report remains an explicit action. */
export function ReportPreviewCard({
  projectId, projectName, clientName, review, summary, released, sourceReady,
}: Props) {
  useLanguage();
  const base = `/projecten/${encodeURIComponent(projectId)}`;
  return (
    <aside className="wi-report-aside" aria-label={t("Rapportvoorbeeld")}>
      <div className="wi-report-paper-wrap">
        <div className="wi-report-paper">
          <div className="wi-report-paper-brand">WeldInspect Pro</div>
          <Badge tone={released ? "success" : "warning"}>
            {released ? t("Vrijgegeven") : t("Concept")}
          </Badge>
          <h2>{t("Las- en inspectierapport")}</h2>
          <p className="wi-report-paper-project">{projectName}</p>
          <p className="wi-muted">{clientName || t("Opdrachtgever niet vastgelegd")}</p>
          <dl className="wi-report-paper-metrics">
            <div><dt>{t("Lassen conform")}</dt><dd>{sourceReady && summary ? `${summary.conform} / ${summary.total}` : t("Onbekend")}</dd></div>
            <div><dt>{t("Open lasacties")}</dt><dd>{sourceReady && summary ? summary.open : t("Onbekend")}</dd></div>
            <div><dt>{t("Dossieronderdelen")}</dt><dd>{sourceReady ? `${review.requirements.filter((item) => item.satisfied).length} / ${review.requirements.length}` : t("Onbekend")}</dd></div>
          </dl>
          <p className="wi-report-paper-note">{t("Inspecties · Afwijkingen en herstel · Bijlagen")}</p>
        </div>
      </div>
      <div className="wi-report-preview-actions">
        {sourceReady ? (
          <Link className="btn btn-secondary" to={`${base}/ce-report`}>
            <FileText size={17} />{released ? t("Rapport bekijken") : t("Concept bekijken")}
          </Link>
        ) : <p className="wi-muted">{t("Laad de actuele rapportbron om verder te gaan.")}</p>}
        <p className="wi-muted">{t("Dit overzicht gebruikt de projectgegevens. Open het volledige rapport om de inhoud en bijlagen te controleren.")}</p>
      </div>
      <Card className="wi-report-version">
        <details>
          <summary>{t("Versie en historie bekijken")}</summary>
          <DetailList items={[
            [t("Bronversie"), review.revision],
            ["SHA-256", review.source_hash || t("Niet aangeleverd")],
            [t("Beoordeeld door"), review.latest_review?.actor_name || t("Nog niet beoordeeld")],
            [t("Beoordeling"), dateTime(review.latest_review?.created_at)],
            [t("Vrijgegeven door"), released ? review.release?.actor_name || t("Gebruiker vastgelegd") : t("Nog niet vrijgegeven")],
            [t("Vrijgegeven op"), released ? dateTime(review.release?.released_at) : "—"],
          ]} />
          <Link to={`${base}/historie`}>{t("Alle dossieracties bekijken")}</Link>
        </details>
        <p className="wi-muted">{t("Een gewijzigde bronversie vraagt opnieuw beoordeling en vrijgave.")}</p>
      </Card>
    </aside>
  );
}
