import { type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { customerStatusLabel } from "@/api/superadminCustomers";
import "./customers.css";

export function State({
  loading,
  error,
  onRetry,
  children,
}: {
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  if (loading)
    return (
      <div className="wi-panel customer-state" role="status">
        Gegevens laden…
      </div>
    );
  if (error)
    return (
      <div className="wi-panel customer-state" role="alert">
        <strong>Gegevens niet beschikbaar</strong>
        <p>
          {error instanceof Error
            ? error.message
            : "De server heeft geen geldig antwoord gegeven."}
        </p>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            Opnieuw proberen
          </Button>
        )}
      </div>
    );
  return <>{children}</>;
}
export function CustomerBadge({ status }: { status: string }) {
  const tone =
    status === "active"
      ? "success"
      : ["trial", "trialing", "past_due", "pending_payment"].includes(status)
        ? "warning"
        : ["suspended", "cancelled", "expired"].includes(status)
          ? "danger"
          : "neutral";
  return <Badge tone={tone}>{customerStatusLabel(status)}</Badge>;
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
    <section className="wi-panel customer-metric">
      <span>{label}</span>
      <strong>{value ?? "Niet beschikbaar"}</strong>
      {note && <small>{note}</small>}
    </section>
  );
}
export const date = (value: string | null | undefined, time = false) => {
  if (!value) return "Niet beschikbaar";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Niet beschikbaar";
  return time
    ? parsed.toLocaleString("nl-NL")
    : parsed.toLocaleDateString("nl-NL");
};
export const money = (value: number | null | undefined, currency = "EUR") =>
  value == null
    ? "Niet beschikbaar"
    : new Intl.NumberFormat("nl-NL", { style: "currency", currency }).format(
        value / 100,
      );
export function Notice({
  error,
  message,
}: {
  error?: unknown;
  message?: string | null;
}) {
  return (
    <>
      {error ? (
        <div className="customer-alert is-error" role="alert">
          {error instanceof Error ? error.message : String(error)}
        </div>
      ) : null}
      {message && (
        <div className="customer-alert" role="status">
          {message}
        </div>
      )}
    </>
  );
}
export function ReasonField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="wi-field">
      Reden
      <textarea
        value={value}
        disabled={disabled}
        minLength={3}
        maxLength={500}
        required
        rows={2}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Waarom is deze wijziging nodig?"
      />
    </label>
  );
}
