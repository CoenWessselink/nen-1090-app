import { getLocale } from '@/i18n/language';
import { t, useLanguage, translateSystemMessage } from '@/i18n';
import { type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { customerStatusLabel } from "@/api/superadminCustomers";
import { ApiError } from "@/api/client";
import "./customers.css";

function PricingReviewAction({ error }: { error: unknown }) {
  if (!(error instanceof ApiError) || !error.details || typeof error.details !== 'object') return null;
  const details = error.details as { code?: unknown; detail?: { code?: unknown } };
  if ((details.code ?? details.detail?.code) !== 'BILLING_PRICING_REVIEW_REQUIRED') return null;
  return <p><a className="customer-link" href="mailto:info@weldinspectpro.com?subject=WeldInspectPro%20tariefcontrole">{t('Tarief laten bevestigen')}</a></p>;
}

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
  useLanguage();
  if (loading)
    return (
      <div className="wi-panel customer-state" role="status">{t("Gegevens laden…")}</div>
    );
  if (error)
    return (
      <div className="wi-panel customer-state" role="alert">
        <strong>{t("Gegevens niet beschikbaar")}</strong>
        <p>
          {error instanceof Error
            ? translateSystemMessage(error.message)
            : t("De server heeft geen geldig antwoord gegeven.")}
        </p>
        <PricingReviewAction error={error} />
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>{t("Opnieuw proberen")}</Button>
        )}
      </div>
    );
  return <>{children}</>;
}
export function CustomerBadge({ status }: { status: string }) {
  useLanguage();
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
  useLanguage();
  return (
    <section className="wi-panel customer-metric">
      <span>{label}</span>
      <strong>{value ?? t("Niet beschikbaar")}</strong>
      {note && <small>{note}</small>}
    </section>
  );
}
export const date = (value: string | null | undefined, time = false) => {
  if (!value) return t("Niet beschikbaar");
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return t("Niet beschikbaar");
  return time
    ? parsed.toLocaleString(getLocale())
    : parsed.toLocaleDateString(getLocale());
};
export const money = (value: number | null | undefined, currency = "EUR") =>
  value == null
    ? t("Niet beschikbaar")
    : new Intl.NumberFormat(getLocale(), { style: "currency", currency }).format(
        value / 100,
      );
export function Notice({
  error,
  message,
}: {
  error?: unknown;
  message?: string | null;
}) {
  useLanguage();
  return (
    <>
      {error ? (
        <div className="customer-alert is-error" role="alert">
          {translateSystemMessage(error instanceof Error ? error.message : String(error))}
          <PricingReviewAction error={error} />
        </div>
      ) : null}
      {message && (
        <div className="customer-alert" role="status">
          {translateSystemMessage(message)}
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
  useLanguage();
  return (
    <label className="wi-field">{t("Reden")}<textarea
        value={value}
        disabled={disabled}
        minLength={3}
        maxLength={500}
        required
        rows={2}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("Waarom is deze wijziging nodig?")}
      />
    </label>
  );
}
