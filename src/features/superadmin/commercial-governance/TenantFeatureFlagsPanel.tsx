import { useState } from "react";
import {
  updateTenantFeatureFlag,
  resetTenantFeatureFlag,
  type TenantFeatureSummary,
  type TenantFeatureFlag,
} from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import { Notice, ReasonField } from "../customers/customer-ui";

export function TenantFeatureFlagsPanel({
  tenantId,
  tenantName,
  features,
  onRefresh,
}: {
  tenantId: string;
  tenantName?: string;
  features: TenantFeatureSummary;
  onRefresh: () => void | Promise<unknown>;
}) {
  const [editing, setEditing] = useState<TenantFeatureFlag | null>(null);
  const [reset, setReset] = useState(false);
  const [reason, setReason] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  function open(item: TenantFeatureFlag, clear = false) {
    setEditing(item);
    setReset(clear);
    setReason("");
    setError(null);
    setRevision(features.revision);
  }
  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      if (reset)
        await resetTenantFeatureFlag(
          tenantId,
          editing.feature_key,
          reason,
          revision,
        );
      else
        await updateTenantFeatureFlag(
          tenantId,
          editing.feature_key,
          !editing.enabled,
          reason,
          revision,
        );
      setEditing(null);
      setMessage("Functie-instelling opgeslagen.");
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wi-panel customer-panel-body">
      <h2>Functies</h2>
      <p>De effectieve keuze en de herkomst van iedere instelling.</p>
      <Notice message={message} />
      <div className="customer-table-wrap">
        <table className="wi-table">
          <thead>
            <tr>
              <th>Functie</th>
              <th>Keuze</th>
              <th>Herkomst</th>
              <th>Actie</th>
            </tr>
          </thead>
          <tbody>
            {features.items.map((item) => (
              <tr key={item.feature_key}>
                <td>
                  <strong>{item.name}</strong>
                  <p className="customer-subtle">
                    {item.enforcement === "enforced"
                      ? "Technisch gehandhaafd op de gekoppelde routes."
                      : "Opgeslagen instelling; technische handhaving nog niet overal bevestigd."}
                    {item.reason && ` ${item.reason}`}
                  </p>
                </td>
                <td>
                  <Badge
                    tone={
                      item.source === "unknown"
                        ? "neutral"
                        : item.enabled
                          ? "success"
                          : "neutral"
                    }
                  >
                    {item.source === "unknown"
                      ? "Onbekend"
                      : item.enabled
                        ? "Aan"
                        : "Uit"}
                  </Badge>
                </td>
                <td>
                  {
                    {
                      plan: "Abonnement",
                      default: "Platforminstelling",
                      tenant_override: "Klantafspraak",
                      unknown: "Onbekend",
                    }[item.source]
                  }
                </td>
                <td>
                  <Button variant="ghost" onClick={() => open(item)}>
                    Wijzigen
                  </Button>
                  {item.source === "tenant_override" && (
                    <Button variant="ghost" onClick={() => open(item, true)}>
                      Abonnement volgen
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!features.items.length && <p>Geen functies in de catalogus.</p>}
      <Modal
        open={!!editing}
        onClose={() => {
          if (!busy) setEditing(null);
        }}
        title={`Functie wijzigen · ${tenantName || tenantId}`}
      >
        <Notice error={error} />
        <h3>{editing?.name}</h3>
        <p>
          {reset
            ? "De klantafspraak wordt verwijderd. De instelling van het abonnement of platform geldt daarna."
            : `Huidig: ${editing?.enabled ? "aan" : "uit"}. Voorgesteld: ${editing?.enabled ? "uit" : "aan"}.`}
        </p>
        <ReasonField value={reason} onChange={setReason} />
        <div className="customer-actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setEditing(null)}
          >
            Annuleren
          </Button>
          <Button
            disabled={busy || reason.trim().length < 3}
            onClick={() => void save()}
          >
            {busy ? "Opslaan…" : "Wijziging bevestigen"}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
