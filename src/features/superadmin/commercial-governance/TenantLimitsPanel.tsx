import { getLocale } from '@/i18n/language';
import { t, useLanguage } from '@/i18n';
import { useState } from "react";
import {
  updateTenantLimit,
  resetTenantLimit,
  type TenantLimitRow,
  type TenantLimitSummary,
} from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { Notice, ReasonField } from "../customers/customer-ui";

export function TenantLimitsPanel({
  tenantId,
  tenantName,
  limits,
  onRefresh,
}: {
  tenantId: string;
  tenantName?: string;
  limits: TenantLimitSummary | null;
  onRefresh: () => void | Promise<unknown>;
}) {
  useLanguage();
  const [editing, setEditing] = useState<TenantLimitRow | null>(null);
  const [value, setValue] = useState("");
  const [unlimited, setUnlimited] = useState(false);
  const [reason, setReason] = useState("");
  const [revision, setRevision] = useState(0);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  if (!limits) return <p>{t("Gebruiksgegevens zijn niet beschikbaar.")}</p>;
  function open(row: TenantLimitRow, clear = false) {
    setEditing(row);
    setValue(row.limit == null ? "" : String(row.limit));
    setUnlimited(row.unlimited);
    setReason("");
    setError(null);
    setRevision(limits!.revision);
    setReset(clear);
  }
  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      if (reset)
        await resetTenantLimit(tenantId, editing.key, reason, revision);
      else
        await updateTenantLimit(tenantId, editing.key, {
          limit: unlimited ? undefined : Number(value),
          unlimited,
          reason,
          expected_revision: revision,
        });
      setEditing(null);
      setMessage(t("Gebruiksafspraak opgeslagen."));
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>{t("Gebruik")}</h2>
        <Button variant="secondary" onClick={() => void onRefresh()}>{t("Vernieuwen")}</Button>
      </div>
      <Notice message={message} />
      <div className="customer-table-wrap">
        <table className="wi-table">
          <thead>
            <tr>
              <th>{t("Onderdeel")}</th>
              <th>{t("Gebruik")}</th>
              <th>{t("Afgesproken")}</th>
              <th>{t("Herkomst")}</th>
              <th>{t("Status")}</th>
              <th>{t("Actie")}</th>
            </tr>
          </thead>
          <tbody>
            {limits.limits.map((row) => (
              <tr key={row.key}>
                <td>
                  <strong>{row.label}</strong>
                  {row.enforcement === "configured_only" && (
                    <p className="customer-subtle">{t("Instelling; handhaving nog niet overal bevestigd.")}</p>
                  )}
                </td>
                <td>
                  {row.used == null
                    ? t("Niet beschikbaar")
                    : row.used.toLocaleString(getLocale(), {
                        maximumFractionDigits: 2,
                      })}
                  {row.used != null && row.limit != null && row.limit > 0 && (
                    <div>
                      <progress
                        className="customer-meter"
                        value={Math.min(row.used, row.limit)}
                        max={row.limit}
                        aria-label={t("{value0}: {value1} van {value2}", { value0: row.label, value1: row.used, value2: row.limit })}
                      />
                    </div>
                  )}
                </td>
                <td>
                  {row.unlimited
                    ? t("Onbeperkt")
                    : (row.limit ?? t("Niet ingesteld"))}
                </td>
                <td>
                  {row.source === "plan"
                    ? t("Abonnement")
                    : row.source === "tenant_override"
                      ? t("Klantafspraak")
                      : t("Onbekend")}
                </td>
                <td>
                  <Badge
                    tone={
                      row.status === "unavailable"
                        ? "neutral"
                        : row.status === "exceeded"
                          ? "danger"
                          : row.status === "warning"
                            ? "warning"
                            : "success"
                    }
                  >
                    {
                      {
                        unavailable: t("Niet meetbaar"),
                        exceeded: t("Grens bereikt"),
                        warning: t("Bijna bereikt"),
                        ok: t("Binnen grens"),
                      }[row.status]
                    }
                  </Badge>
                  {row.reason && (
                    <small className="customer-subtle">{row.reason}</small>
                  )}
                </td>
                <td>
                  <Button variant="ghost" onClick={() => open(row)}>{t("Aanpassen")}</Button>
                  {row.source === "tenant_override" && (
                    <Button variant="ghost" onClick={() => open(row, true)}>{t("Abonnement volgen")}</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal
        open={!!editing}
        onClose={() => {
          if (!busy) setEditing(null);
        }}
        title={t("{value0} · {value1}", { value0: reset ? t("Abonnement volgen") : t("Gebruiksafspraak wijzigen"), value1: tenantName || tenantId })}
      >
        <Notice error={error} />
        <h3>{editing?.label}</h3>
        <p>{t("Huidig:")}{" "}
          {editing?.unlimited
            ? t("onbeperkt")
            : (editing?.limit ?? t("niet ingesteld"))}{" "}{t("· gebruikt: ")}{editing?.used ?? t("onbekend")}
        </p>
        {reset ? (
          <p>{t("De afwijkende klantafspraak wordt verwijderd. De grens van het abonnement geldt daarna.")}</p>
        ) : (
          <>
            <label className="customer-checkbox">
              <input
                type="checkbox"
                checked={unlimited}
                onChange={(event) => setUnlimited(event.target.checked)}
              />{" "}{t("Onbeperkt")}</label>
            <label className="wi-field">{t("Nieuwe grens")}<Input
                type="number"
                min={0}
                step={1}
                disabled={unlimited}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </label>
          </>
        )}
        <ReasonField value={reason} onChange={setReason} />
        <div className="customer-actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setEditing(null)}
          >{t("Annuleren")}</Button>
          <Button
            disabled={
              busy ||
              reason.trim().length < 3 ||
              (!reset &&
                !unlimited &&
                (value === "" ||
                  !Number.isInteger(Number(value)) ||
                  Number(value) < 0))
            }
            onClick={() => void save()}
          >
            {busy ? t("Opslaan…") : t("Wijziging bevestigen")}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
