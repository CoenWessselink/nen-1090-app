import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowRight, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { normalizeInspectionResult } from "@/features/welds/inspectionEvidence";
import { useSupportSessionStore } from "@/features/superadmin/customers/supportSessionStore";

export function useSupportReadScope() {
  return useSupportSessionStore((state) => Boolean(state.session));
}

export const statusLabel = (value: unknown) =>
  ({
    uninspected: "Niet gecontroleerd",
    in_control: "In controle / herinspectie",
    conform: "Conform",
    not_conform: "Niet conform",
    not_applicable: "N.v.t.",
  })[normalizeInspectionResult(value)];
export function InspectionStatus({ value }: { value: unknown }) {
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
  return (
    <Card className="wi-panel wi-stat">
      <div className="wi-stat-label">{label}</div>
      <div className="wi-stat-value">{value ?? "Onbekend"}</div>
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
  return (
    <div
      className={`wi-alert ${tone === "info" ? "" : `wi-alert-${tone}`}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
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
  if (loading)
    return (
      <div className="wi-state" role="status">
        Gegevens worden geladen…
      </div>
    );
  if (error)
    return (
      <div className="wi-state" role="alert">
        <h3>
          <AlertCircle size={18} /> Gegevens niet geladen
        </h3>
        <p>
          {error instanceof Error
            ? error.message
            : "De actuele gegevens konden niet worden opgehaald."}
        </p>
        {onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCw size={16} /> Opnieuw proberen
          </Button>
        ) : null}
      </div>
    );
  if (empty)
    return (
      <div className="wi-state">
        <h3>{empty}</h3>
        {children}
      </div>
    );
  return <>{children}</>;
}
export function ProjectTabs({
  projectId,
  active,
}: {
  projectId: string;
  active: "overzicht" | "lassen" | "documenten" | "ce-v2" | "historie";
}) {
  const support = useSupportReadScope();
  return (
    <nav className="wi-tabs" aria-label="Projectonderdelen">
      {[
        ["overzicht", "Overzicht"],
        ["lassen", "Lassen"],
        ["documenten", "Documenten"],
        ["ce-v2", "Dossier"],
        ["historie", "Historie"],
      ]
        .filter(([path]) => !support || path !== "documenten")
        .map(([path, label]) => (
          <Link
            key={path}
            to={`/projecten/${projectId}/${path}`}
            className={active === path ? "active" : ""}
            aria-current={active === path ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
    </nav>
  );
}
export function DetailList({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="wi-detail-list">
      {items.map(([label, value]) => (
        <div key={label} style={{ display: "contents" }}>
          <dt>{label}</dt>
          <dd>{value || "Niet vastgelegd"}</dd>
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
  if (!value) return "Onbekend";
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? "Onbekend"
    : d.toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" });
}
export function fileLabel(row: Record<string, unknown>) {
  return String(
    row.filename ||
      row.file_name ||
      row.uploaded_filename ||
      row.title ||
      row.name ||
      "Document",
  );
}
export function textValue(value: unknown, fallback = "Niet vastgelegd") {
  return value === undefined || value === null || value === ""
    ? fallback
    : String(value);
}
