import { t, useLanguage } from '@/i18n';
import { useState } from "react";
import type { GovernanceAuditEvent } from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/modal/Modal";
import { date } from "../customers/customer-ui";

const actionLabel = (action: string) =>
  ({
    "customer.created": t("Klant aangemaakt"),
    "customer.profile_updated": t("Bedrijfsgegevens gewijzigd"),
    "customer.user_added": t("Gebruiker toegevoegd"),
    "customer.user_role_changed": t("Gebruikersrol gewijzigd"),
    "customer.user_revoked": t("Toegang ingetrokken"),
    "customer.invitation_sent": t("Uitnodiging verstuurd"),
    "customer.invitation_failed": t("Verzending mislukt"),
    "subscription.updated": t("Abonnement gewijzigd"),
    "subscription.trial_extended": t("Proefperiode verlengd"),
    "subscription.suspended": t("Toegang gepauzeerd"),
    "subscription.active": t("Toegang hersteld"),
    "subscription.cancelled": t("Toegang beëindigd"),
    "limit.updated": t("Gebruiksafspraak gewijzigd"),
    "limit.override_cleared": t("Gebruiksafspraak teruggezet"),
    "feature_flag.updated": t("Functie gewijzigd"),
    "feature_flag.override_cleared": t("Functie teruggezet"),
    "support.started": t("Ondersteuning gestart"),
    "support.ended": t("Ondersteuning beëindigd"),
    "support.read": t("Gegevens tijdens ondersteuning bekeken"),
  })[action] ?? action;
function exportEvents(events: GovernanceAuditEvent[]) {
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    return `"${(/^[=+@-]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
  };
  const content = [
    [t("Tijd"), t("Klant"), t("Actie"), t("Uitvoerder"), t("Reden")],
    ...events.map((event) => [
      event.created_at,
      event.tenant_id,
      actionLabel(event.action),
      event.actor_email || event.actor_user_id,
      event.reason,
    ]),
  ]
    .map((row) => row.map(cell).join(";"))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "klanthistorie.csv";
  link.click();
  URL.revokeObjectURL(url);
}
export function GovernanceAuditLog({
  events,
  compact = false,
}: {
  events: GovernanceAuditEvent[];
  compact?: boolean;
}) {
  useLanguage();
  const [selected, setSelected] = useState<GovernanceAuditEvent | null>(null);
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>{compact ? t("Recente activiteit") : t("Historie")}</h2>
        {!compact && (
          <Button
            variant="secondary"
            disabled={!events.length}
            onClick={() => exportEvents(events)}
          >{t("Export selectie")}</Button>
        )}
      </div>
      {events.length ? (
        <div className="customer-table-wrap">
          <table className="wi-table">
            <thead>
              <tr>
                <th>{t("Tijd")}</th>
                <th>{t("Actie")}</th>
                <th>{t("Uitvoerder")}</th>
                {!compact && (
                  <>
                    <th>{t("Reden")}</th>
                    <th>{t("Detail")}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {events.slice(0, compact ? 5 : events.length).map((event) => (
                <tr key={event.id}>
                  <td>{date(event.created_at, true)}</td>
                  <td>{actionLabel(event.action)}</td>
                  <td>
                    {event.actor_email ||
                      event.actor_user_id ||
                      t("Niet vastgelegd")}
                  </td>
                  {!compact && (
                    <>
                      <td>{event.reason || t("Niet vastgelegd")}</td>
                      <td>
                        <Button
                          variant="ghost"
                          onClick={() => setSelected(event)}
                        >{t("Vóór / na")}</Button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{t("Er zijn nog geen geregistreerde wijzigingen in deze selectie.")}</p>
      )}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={t("Wijziging bekijken")}
      >
        {selected && (
          <>
            <p>
              <strong>{actionLabel(selected.action)}</strong> ·{" "}
              {date(selected.created_at, true)}
            </p>
            <p>{selected.reason || t("Reden niet vastgelegd")}</p>
            <div className="wi-grid-2">
              <div>
                <h3>{t("Vóór")}</h3>
                <pre className="customer-json">
                  {selected.before_json
                    ? JSON.stringify(selected.before_json, null, 2)
                    : t("Niet vastgelegd")}
                </pre>
              </div>
              <div>
                <h3>{t("Na")}</h3>
                <pre className="customer-json">
                  {selected.after_json
                    ? JSON.stringify(selected.after_json, null, 2)
                    : t("Niet vastgelegd")}
                </pre>
              </div>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
