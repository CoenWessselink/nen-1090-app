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
  const [editing, setEditing] = useState<TenantLimitRow | null>(null);
  const [value, setValue] = useState("");
  const [unlimited, setUnlimited] = useState(false);
  const [reason, setReason] = useState("");
  const [revision, setRevision] = useState(0);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  if (!limits) return <p>Gebruiksgegevens zijn niet beschikbaar.</p>;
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
      setMessage("Gebruiksafspraak opgeslagen.");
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
        <h2>Gebruik</h2>
        <Button variant="secondary" onClick={() => void onRefresh()}>
          Vernieuwen
        </Button>
      </div>
      <Notice message={message} />
      <div className="customer-table-wrap">
        <table className="wi-table">
          <thead>
            <tr>
              <th>Onderdeel</th>
              <th>Gebruik</th>
              <th>Afgesproken</th>
              <th>Herkomst</th>
              <th>Status</th>
              <th>Actie</th>
            </tr>
          </thead>
          <tbody>
            {limits.limits.map((row) => (
              <tr key={row.key}>
                <td>
                  <strong>{row.label}</strong>
                  {row.enforcement === "configured_only" && (
                    <p className="customer-subtle">
                      Instelling; handhaving nog niet overal bevestigd.
                    </p>
                  )}
                </td>
                <td>
                  {row.used == null
                    ? "Niet beschikbaar"
                    : row.used.toLocaleString("nl-NL", {
                        maximumFractionDigits: 2,
                      })}
                  {row.used != null && row.limit != null && row.limit > 0 && (
                    <div>
                      <progress
                        className="customer-meter"
                        value={Math.min(row.used, row.limit)}
                        max={row.limit}
                        aria-label={`${row.label}: ${row.used} van ${row.limit}`}
                      />
                    </div>
                  )}
                </td>
                <td>
                  {row.unlimited
                    ? "Onbeperkt"
                    : (row.limit ?? "Niet ingesteld")}
                </td>
                <td>
                  {row.source === "plan"
                    ? "Abonnement"
                    : row.source === "tenant_override"
                      ? "Klantafspraak"
                      : "Onbekend"}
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
                        unavailable: "Niet meetbaar",
                        exceeded: "Grens bereikt",
                        warning: "Bijna bereikt",
                        ok: "Binnen grens",
                      }[row.status]
                    }
                  </Badge>
                  {row.reason && (
                    <small className="customer-subtle">{row.reason}</small>
                  )}
                </td>
                <td>
                  <Button variant="ghost" onClick={() => open(row)}>
                    Aanpassen
                  </Button>
                  {row.source === "tenant_override" && (
                    <Button variant="ghost" onClick={() => open(row, true)}>
                      Abonnement volgen
                    </Button>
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
        title={`${reset ? "Abonnement volgen" : "Gebruiksafspraak wijzigen"} · ${tenantName || tenantId}`}
      >
        <Notice error={error} />
        <h3>{editing?.label}</h3>
        <p>
          Huidig:{" "}
          {editing?.unlimited
            ? "onbeperkt"
            : (editing?.limit ?? "niet ingesteld")}{" "}
          · gebruikt: {editing?.used ?? "onbekend"}
        </p>
        {reset ? (
          <p>
            De afwijkende klantafspraak wordt verwijderd. De grens van het
            abonnement geldt daarna.
          </p>
        ) : (
          <>
            <label className="customer-checkbox">
              <input
                type="checkbox"
                checked={unlimited}
                onChange={(event) => setUnlimited(event.target.checked)}
              />{" "}
              Onbeperkt
            </label>
            <label className="wi-field">
              Nieuwe grens
              <Input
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
          >
            Annuleren
          </Button>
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
            {busy ? "Opslaan…" : "Wijziging bevestigen"}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
