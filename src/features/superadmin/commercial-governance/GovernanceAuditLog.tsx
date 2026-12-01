import { useState } from "react";
import type { GovernanceAuditEvent } from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/modal/Modal";
import { date } from "../customers/customer-ui";

const actionLabel = (action: string) =>
  ({
    "customer.created": "Klant aangemaakt",
    "customer.profile_updated": "Bedrijfsgegevens gewijzigd",
    "customer.user_added": "Gebruiker toegevoegd",
    "customer.user_role_changed": "Gebruikersrol gewijzigd",
    "customer.user_revoked": "Toegang ingetrokken",
    "customer.invitation_sent": "Uitnodiging verstuurd",
    "customer.invitation_failed": "Verzending mislukt",
    "subscription.updated": "Abonnement gewijzigd",
    "subscription.trial_extended": "Proefperiode verlengd",
    "subscription.suspended": "Toegang gepauzeerd",
    "subscription.active": "Toegang hersteld",
    "subscription.cancelled": "Toegang beëindigd",
    "limit.updated": "Gebruiksafspraak gewijzigd",
    "limit.override_cleared": "Gebruiksafspraak teruggezet",
    "feature_flag.updated": "Functie gewijzigd",
    "feature_flag.override_cleared": "Functie teruggezet",
    "support.started": "Ondersteuning gestart",
    "support.ended": "Ondersteuning beëindigd",
    "support.read": "Gegevens tijdens ondersteuning bekeken",
  })[action] ?? action;
function exportEvents(events: GovernanceAuditEvent[]) {
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    return `"${(/^[=+@-]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
  };
  const content = [
    ["Tijd", "Klant", "Actie", "Uitvoerder", "Reden"],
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
  const [selected, setSelected] = useState<GovernanceAuditEvent | null>(null);
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>{compact ? "Recente activiteit" : "Historie"}</h2>
        {!compact && (
          <Button
            variant="secondary"
            disabled={!events.length}
            onClick={() => exportEvents(events)}
          >
            Export selectie
          </Button>
        )}
      </div>
      {events.length ? (
        <div className="customer-table-wrap">
          <table className="wi-table">
            <thead>
              <tr>
                <th>Tijd</th>
                <th>Actie</th>
                <th>Uitvoerder</th>
                {!compact && (
                  <>
                    <th>Reden</th>
                    <th>Detail</th>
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
                      "Niet vastgelegd"}
                  </td>
                  {!compact && (
                    <>
                      <td>{event.reason || "Niet vastgelegd"}</td>
                      <td>
                        <Button
                          variant="ghost"
                          onClick={() => setSelected(event)}
                        >
                          Vóór / na
                        </Button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Er zijn nog geen geregistreerde wijzigingen in deze selectie.</p>
      )}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Wijziging bekijken"
      >
        {selected && (
          <>
            <p>
              <strong>{actionLabel(selected.action)}</strong> ·{" "}
              {date(selected.created_at, true)}
            </p>
            <p>{selected.reason || "Reden niet vastgelegd"}</p>
            <div className="wi-grid-2">
              <div>
                <h3>Vóór</h3>
                <pre className="customer-json">
                  {selected.before_json
                    ? JSON.stringify(selected.before_json, null, 2)
                    : "Niet vastgelegd"}
                </pre>
              </div>
              <div>
                <h3>Na</h3>
                <pre className="customer-json">
                  {selected.after_json
                    ? JSON.stringify(selected.after_json, null, 2)
                    : "Niet vastgelegd"}
                </pre>
              </div>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
