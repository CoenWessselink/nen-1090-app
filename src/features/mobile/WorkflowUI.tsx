import { getLocale } from '@/i18n/language';
import { t, useLanguage, translateSystemMessage } from '@/i18n';
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowRight, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { normalizeInspectionResult } from "@/features/welds/inspectionEvidence";
import { useAccess } from "@/hooks/useAccess";
import { ProjectFlowNavigation } from "./ProjectFlowNavigation";
import type { ProjectFlowArea } from "./projectFlowModel";
import { useSupportSessionStore } from "@/features/superadmin/customers/supportSessionStore";

export function useSupportReadScope() {
  return useSupportSessionStore((state) => Boolean(state.session));
}

export const statusLabel = (value: unknown) =>
  ({
    uninspected: t("Niet gecontroleerd"),
    in_control: t("In controle / herinspectie"),
    conform: t("Conform"),
    not_conform: t("Niet conform"),
    not_applicable: t("N.v.t."),
  })[normalizeInspectionResult(value)];
export function InspectionStatus({ value }: { value: unknown }) {
  useLanguage();
  const result = normalizeInspectionResult(value);
  const tone: BadgeTone =
    result === "conform"
      ? "success"
      : result === "not_conform"
        ? "danger"
        : result === "in_control"
          ? "info"
          : "neutral";
  return <Badge tone={tone}>{statusLabel(value)}</Badge>;
}
export function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  useLanguage();
  return (
    <Card className="wi-panel wi-stat">
      <div className="wi-stat-label">{label}</div>
      <div className="wi-stat-value">{value ?? t("Onbekend")}</div>
      {note ? <div className="wi-stat-note">{note}</div> : null}
    </Card>
  );
}
export function Message({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "error" | "success" | "warning";
}) {
  useLanguage();
  return (
    <div
      className={`wi-alert ${tone === "info" ? "" : `wi-alert-${tone}`}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {typeof children === 'string' ? translateSystemMessage(children) : children}
    </div>
  );
}
export function ResourceState({
  loading,
  error,
  onRetry,
  empty,
  children,
}: {
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: string;
  children?: ReactNode;
}) {
  useLanguage();
  if (loading)
    return (
      <div className="wi-state" role="status">{t("Gegevens worden geladen…")}</div>
    );
  if (error)
    return (
      <div className="wi-state" role="alert">
        <h3>
          <AlertCircle size={18} />{t(" Gegevens niet geladen")}</h3>
        <p>
          {error instanceof Error
            ? translateSystemMessage(error.message)
            : t("De actuele gegevens konden niet worden opgehaald.")}
        </p>
        {onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCw size={16} />{t(" Opnieuw proberen")}</Button>
        ) : null}
      </div>
    );
  if (empty)
    return (
      <div className="wi-state">
        <h3>{translateSystemMessage(empty)}</h3>
        {children}
      </div>
    );
  return <>{children}</>;
}
export function ProjectTabs({ projectId, active }: { projectId: string; active: ProjectFlowArea }) {
  const support = useSupportReadScope();
  const writable = useAccess("projects.write");
  return <ProjectFlowNavigation projectId={projectId} active={active} writable={writable} support={support} />;
}
export function DetailList({ items }: { items: Array<[string, ReactNode]> }) {
  useLanguage();
  return (
    <dl className="wi-detail-list">
      {items.map(([label, value]) => (
        <div key={label} style={{ display: "contents" }}>
          <dt>{label}</dt>
          <dd>{value || t("Niet vastgelegd")}</dd>
        </div>
      ))}
    </dl>
  );
}
export function ActionLink({
  to,
  title,
  detail,
}: {
  to: string;
  title: string;
  detail?: string;
}) {
  return (
    <Link className="wi-action-item" to={to}>
      <div style={{ flex: 1 }}>
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </div>
      <ArrowRight size={17} />
    </Link>
  );
}
export function dateTime(value: unknown) {
  if (!value) return t("Onbekend");
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? t("Onbekend")
    : d.toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" });
}
export function fileLabel(row: Record<string, unknown>) {
  return String(
    row.filename ||
      row.file_name ||
      row.uploaded_filename ||
      row.title ||
      row.name ||
      t("Document"),
  );
}
export function textValue(value: unknown, fallback = t("Niet vastgelegd")) {
  return value === undefined || value === null || value === ""
    ? fallback
    : String(value);
}
