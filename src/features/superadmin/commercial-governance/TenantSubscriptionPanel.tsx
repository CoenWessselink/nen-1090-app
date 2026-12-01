import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  cancelProviderSubscription,
  cancelScheduledSubscriptionChange,
  retryScheduledSubscriptionChange,
  previewSubscriptionChange,
  extendTrial,
  suspendTenant,
  reactivateTenant,
  cancelTenant,
  getPlans,
  getTenantSubscription,
  updateTenantSubscription,
  type TenantSubscription,
  type SubscriptionChange,
} from "@/api/superadminCommercialGovernance";
import { customerStatusLabel } from "@/api/superadminCustomers";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/modal/Modal";
import {
  CustomerBadge,
  Notice,
  ReasonField,
  State,
  date,
  money,
} from "../customers/customer-ui";

type Action =
  | "edit"
  | "trial"
  | "suspend"
  | "reactivate"
  | "cancel"
  | "cancelProvider"
  | "cancelChange"
  | "retryChange";
const actionLabels: Record<Action, string> = {
  edit: "Abonnement wijzigen",
  trial: "Proefperiode verlengen",
  suspend: "Toegang pauzeren",
  reactivate: "Toegang heractiveren",
  cancel: "Lokale toegang beëindigen",
  cancelProvider: "Terugkerende betaling beëindigen",
  cancelChange: "Geplande wijziging annuleren",
  retryChange: "Providerwijziging opnieuw controleren",
};

export function TenantSubscriptionPanel({
  tenantId,
  tenantName,
  subscription,
  onRefresh,
}: {
  tenantId: string;
  tenantName?: string;
  subscription: TenantSubscription | null;
  onRefresh: () => void | Promise<unknown>;
}) {
  const plans = useQuery({ queryKey: ["commercial-plans"], queryFn: getPlans });
  const [action, setAction] = useState<Action | null>(null);
  const [review, setReview] = useState(false);
  const [before, setBefore] = useState<TenantSubscription | null>(null);
  const [form, setForm] = useState<SubscriptionChange | null>(null);
  const [days, setDays] = useState(14);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const [dateMode, setDateMode] = useState<"now" | "later">("now");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [providerPreview, setProviderPreview] = useState<Awaited<
    ReturnType<typeof previewSubscriptionChange>
  > | null>(null);
  function open(next: Action) {
    if (!subscription) return;
    setBefore(subscription);
    setError(null);
    setMessage("");
    setReason("");
    setReview(next !== "edit");
    setAction(next);
    setDateMode("now");
    setEffectiveDate("");
    setProviderPreview(null);
    setForm({
      plan_code: subscription.plan_code || "",
      status: subscription.status,
      billing_cycle: subscription.interval === "yearly" ? "yearly" : "monthly",
      price_override_cents: subscription.amount_cents,
      seats: subscription.seats || undefined,
      reason: "",
      expected_revision: subscription.revision,
    });
  }
  async function save() {
    if (!action || !before || !form || busy) return;
    setBusy(true);
    setError(null);
    try {
      let changed: TenantSubscription | null = null;
      if (action === "edit")
        changed = await updateTenantSubscription(tenantId, {
          ...form,
          reason,
          expected_revision: before.revision,
          effective_at:
            dateMode === "later" ? new Date(effectiveDate).toISOString() : null,
        });
      if (action === "trial")
        await extendTrial(tenantId, days, reason, before.revision);
      if (action === "suspend")
        await suspendTenant(tenantId, reason, before.revision);
      if (action === "reactivate")
        await reactivateTenant(tenantId, reason, before.revision);
      if (action === "cancel")
        await cancelTenant(tenantId, reason, before.revision);
      if (action === "cancelProvider")
        await cancelProviderSubscription(tenantId, reason, before.revision);
      if (action === "cancelChange" && before.pending_change)
        await cancelScheduledSubscriptionChange(
          tenantId,
          before.pending_change.id,
          reason,
          before.revision,
        );
      if (action === "retryChange" && before.pending_change)
        await retryScheduledSubscriptionChange(
          tenantId,
          before.pending_change.id,
          reason,
          before.revision,
        );
      setAction(null);
      setMessage(
        changed?.pending_change?.status === "needs_review"
          ? "De wijzigingsopdracht vraagt controle. De providerwijziging is nog niet bevestigd."
          : changed?.pending_change
            ? "De wijziging is gepland. De huidige afspraak blijft gelden tot verwerking op de ingangsdatum."
            : "Actie geregistreerd. De actuele afspraak en eventuele vervolgactie staan hieronder.",
      );
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function compareLatest() {
    setBusy(true);
    try {
      const current = await getTenantSubscription(tenantId);
      setBefore(current);
      setReview(false);
      setError(null);
      await onRefresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function checkEffect() {
    if (!form || !before || busy) return;
    if (
      dateMode === "later" &&
      (!effectiveDate || Date.parse(effectiveDate) <= Date.now())
    ) {
      setError(new Error("Kies een toekomstige ingangsdatum."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (before.provider_subscription_id)
        setProviderPreview(
          await previewSubscriptionChange(tenantId, {
            ...form,
            reason,
            expected_revision: before.revision,
          }),
        );
      setReview(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  if (!subscription)
    return (
      <State
        error={new Error("Abonnementsgegevens zijn niet beschikbaar.")}
        onRetry={() => void onRefresh()}
      />
    );
  const period =
    subscription.interval === "yearly"
      ? "jaar"
      : subscription.interval === "monthly"
        ? "maand"
        : "onbekende periode";
  const newEnd = before
    ? new Date(
        Math.max(
          Date.now(),
          before.trial_ends_at ? new Date(before.trial_ends_at).getTime() : 0,
        ) +
          days * 86400000,
      ).toISOString()
    : null;
  return (
    <section className="wi-panel customer-panel-body">
      <div className="customer-panel-heading">
        <h2>Abonnement</h2>
        <CustomerBadge status={subscription.status} />
      </div>
      <Notice message={message} />
      <div className="wi-grid-2">
        <dl className="customer-summary">
          <div>
            <dt>Plan</dt>
            <dd>
              {subscription.plan_name ||
                subscription.plan_code ||
                "Niet beschikbaar"}
            </dd>
          </div>
          <div>
            <dt>Afgesproken gebruikers</dt>
            <dd>{subscription.seats ?? "Niet beschikbaar"}</dd>
          </div>
          <div>
            <dt>Contracttotaal</dt>
            <dd>
              {money(subscription.amount_cents, subscription.currency || "EUR")}{" "}
              / {period}
            </dd>
          </div>
          <div>
            <dt>Toegang</dt>
            <dd>
              {{
                full_access: "Actief",
                read_only: "Alleen lezen",
                suspended: "Gepauzeerd",
                blocked: "Geblokkeerd",
              }[subscription.access_mode || ""] ||
                subscription.access_mode ||
                "Niet beschikbaar"}
            </dd>
          </div>
          <div>
            <dt>Proefperiode tot</dt>
            <dd>{date(subscription.trial_ends_at)}</dd>
          </div>
          <div>
            <dt>Huidige periode</dt>
            <dd>
              {date(subscription.current_period_start)} –{" "}
              {date(subscription.current_period_end)}
            </dd>
          </div>
        </dl>
        <div>
          <h3>Betaalafspraak</h3>
          <p>
            {subscription.billing_provider === "mollie"
              ? "Mollie beheert de betaalafspraak. Een lokale toegangsactie wijzigt of beëindigt die betaalafspraak niet."
              : "Deze afspraak wordt lokaal beheerd. Een opgeslagen bedrag is geen bewijs van betaling."}
          </p>
          <p className="customer-subtle">
            Wijzigingen tonen eerst het verschil en worden met je reden
            opgeslagen.
          </p>
          <Button onClick={() => open("edit")}>Wijziging voorbereiden</Button>
        </div>
      </div>
      {subscription.pending_change && (
        <div className="customer-alert">
          <h3>
            {subscription.pending_change.action === "expire_access"
              ? "Beëindiging bevestigd"
              : subscription.pending_change.status === "needs_review"
                ? "Wijziging vraagt controle"
                : "Geplande wijziging"}
          </h3>
          <p>
            {subscription.pending_change.action === "expire_access"
              ? "De terugkerende betaling is beëindigd. De lokale toegang eindigt op"
              : "Ingangsdatum:"}{" "}
            {date(subscription.pending_change.effective_at, true)}
          </p>
          <p>{subscription.pending_change.reason}</p>
          {subscription.pending_change.error_code && (
            <p>Controle: {subscription.pending_change.error_code}</p>
          )}
          <div className="customer-actions">
            {subscription.pending_change.status === "pending" &&
              subscription.pending_change.action !== "expire_access" && (
                <Button
                  variant="secondary"
                  onClick={() => open("cancelChange")}
                >
                  Geplande wijziging annuleren
                </Button>
              )}
            {subscription.pending_change.status === "needs_review" && (
              <Button variant="secondary" onClick={() => open("retryChange")}>
                Opnieuw controleren
              </Button>
            )}
          </div>
        </div>
      )}
      {subscription.provider_subscription_id &&
        !subscription.cancel_at_period_end && (
          <Button variant="secondary" onClick={() => open("cancelProvider")}>
            Terugkerende betaling beëindigen
          </Button>
        )}
      <details>
        <summary>Toegang en proefperiode beheren</summary>
        <div className="customer-actions">
          {["trial", "trialing", "expired"].includes(subscription.status) && (
            <Button variant="secondary" onClick={() => open("trial")}>
              Proefperiode verlengen
            </Button>
          )}
          {subscription.status !== "suspended" && (
            <Button variant="secondary" onClick={() => open("suspend")}>
              Toegang pauzeren
            </Button>
          )}
          {["suspended", "cancelled", "expired", "past_due"].includes(
            subscription.status,
          ) && (
            <Button variant="secondary" onClick={() => open("reactivate")}>
              Heractiveren
            </Button>
          )}
          <Button variant="danger" onClick={() => open("cancel")}>
            Toegang beëindigen
          </Button>
        </div>
      </details>
      <Modal
        open={action !== null}
        onClose={() => {
          if (!busy) setAction(null);
        }}
        title={
          action ? `${actionLabels[action]} · ${tenantName || tenantId}` : ""
        }
      >
        <Notice error={error} />
        {error && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void compareLatest()}
          >
            Actuele gegevens ophalen en opnieuw vergelijken
          </Button>
        )}
        {action === "edit" && form && !review && (
          <State
            loading={plans.isPending}
            error={plans.error}
            onRetry={() => void plans.refetch()}
          >
            <div className="customer-form-grid">
              <label className="wi-field">
                Abonnement
                <select
                  value={form.plan_code}
                  onChange={(event) => {
                    const plan = plans.data?.find(
                      (item) => item.code === event.target.value,
                    );
                    setForm({
                      ...form,
                      plan_code: event.target.value,
                      price_override_cents: plan
                        ? form.billing_cycle === "yearly"
                          ? plan.price_yearly_cents
                          : plan.price_monthly_cents
                        : null,
                    });
                  }}
                >
                  {plans.data
                    ?.filter((plan) => plan.is_active)
                    .map((plan) => (
                      <option key={plan.code} value={plan.code}>
                        {plan.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="wi-field">
                Periode
                <select
                  value={form.billing_cycle}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      billing_cycle: event.target.value as "monthly" | "yearly",
                    })
                  }
                >
                  <option value="monthly">Maandelijks</option>
                  <option value="yearly">Jaarlijks</option>
                </select>
              </label>
              <label className="wi-field">
                Afgesproken / gefactureerde gebruikers
                <Input
                  type="number"
                  min={1}
                  required
                  value={form.seats ?? ""}
                  onChange={(event) =>
                    setForm({ ...form, seats: Number(event.target.value) })
                  }
                />
              </label>
              <label className="wi-field">
                Contracttotaal per periode ({subscription.currency || "EUR"})
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={
                    form.price_override_cents == null
                      ? ""
                      : form.price_override_cents / 100
                  }
                  onChange={(event) =>
                    setForm({
                      ...form,
                      price_override_cents:
                        event.target.value === ""
                          ? null
                          : Math.round(Number(event.target.value) * 100),
                    })
                  }
                />
              </label>
            </div>
            <div className="customer-form-grid">
              <label className="wi-field">
                Ingangsdatum
                <select
                  value={dateMode}
                  onChange={(event) =>
                    setDateMode(event.target.value as "now" | "later")
                  }
                >
                  <option value="now">Direct na bevestiging</option>
                  <option value="later">Op een toekomstige datum</option>
                </select>
              </label>
              {dateMode === "later" && (
                <label className="wi-field">
                  Datum en tijd (lokale tijd)
                  <Input
                    type="datetime-local"
                    required
                    value={effectiveDate}
                    onChange={(event) => setEffectiveDate(event.target.value)}
                  />
                </label>
              )}
            </div>
            {before?.provider_subscription_id && (
              <label className="customer-checkbox">
                <input
                  type="checkbox"
                  checked={!!form.sync_provider}
                  onChange={(event) =>
                    setForm({ ...form, sync_provider: event.target.checked })
                  }
                />{" "}
                Deze wijziging ook bij de betaalprovider doorvoeren. Het
                providerbedrag wordt vóór bevestiging gecontroleerd.
              </label>
            )}
          </State>
        )}
        {action === "trial" && (
          <label className="wi-field">
            Extra dagen
            <Input
              type="number"
              min={1}
              max={365}
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            />
          </label>
        )}
        {before &&
          form &&
          ["edit", "trial", "suspend", "reactivate", "cancel"].includes(
            action || "",
          ) &&
          (review || action !== "edit") && (
            <table className="customer-diff">
              <thead>
                <tr>
                  <th>Onderdeel</th>
                  <th>Huidig</th>
                  <th>Voorgesteld</th>
                </tr>
              </thead>
              <tbody>
                {action === "edit" ? (
                  <>
                    <tr>
                      <th>Abonnement</th>
                      <td>{before.plan_name || before.plan_code}</td>
                      <td>
                        {plans.data?.find(
                          (plan) => plan.code === form.plan_code,
                        )?.name || form.plan_code}
                      </td>
                    </tr>
                    <tr>
                      <th>Gebruikers</th>
                      <td>{before.seats ?? "Onbekend"}</td>
                      <td>{form.seats}</td>
                    </tr>
                    <tr>
                      <th>Contracttotaal</th>
                      <td>
                        {money(before.amount_cents, before.currency || "EUR")} /{" "}
                        {period}
                      </td>
                      <td>
                        {money(
                          form.price_override_cents,
                          before.currency || "EUR",
                        )}{" "}
                        / {form.billing_cycle === "monthly" ? "maand" : "jaar"}
                      </td>
                    </tr>
                    <tr>
                      <th>Ingang</th>
                      <td>Huidige afspraak</td>
                      <td>
                        {dateMode === "later"
                          ? date(effectiveDate, true)
                          : "Direct na bevestiging"}
                      </td>
                    </tr>
                  </>
                ) : action === "trial" ? (
                  <tr>
                    <th>Proefeinde</th>
                    <td>{date(before.trial_ends_at, true)}</td>
                    <td>{date(newEnd, true)}</td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <th>Toegang</th>
                      <td>{customerStatusLabel(before.status)}</td>
                      <td>
                        {action === "suspend"
                          ? "Gepauzeerd"
                          : action === "reactivate"
                            ? "Actief"
                            : "Beëindigd"}
                      </td>
                    </tr>
                    <tr>
                      <th>Betaalafspraak</th>
                      <td>{before.billing_provider || "Onbekend"}</td>
                      <td>Niet gewijzigd door deze toegangsactie</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          )}
        {providerPreview && action === "edit" && review && (
          <div className="customer-alert">
            <strong>Gecontroleerd bij de betaalprovider</strong>
            <p>
              {money(
                providerPreview.before_amount_cents,
                providerPreview.currency,
              )}{" "}
              →{" "}
              {money(
                providerPreview.after_amount_cents,
                providerPreview.currency,
              )}{" "}
              inclusief {providerPreview.vat_percent}% btw per nieuwe
              facturatieperiode.
            </p>
            <small>
              Gecontroleerd op {date(providerPreview.generated_at, true)}. Bij
              verwerking wordt de afspraak opnieuw gecontroleerd.
            </small>
          </div>
        )}
        {action === "cancelProvider" && (
          <p>
            De provider stopt toekomstige incasso's. De lokale toegang blijft
            behouden tot het einde van de vastgelegde betaalde periode:{" "}
            <strong>{date(before?.current_period_end, true)}</strong>. Er wordt
            geen terugbetaling uitgevoerd.
          </p>
        )}
        {action === "cancelChange" && (
          <p>
            De nog niet verwerkte wijziging van{" "}
            {date(before?.pending_change?.effective_at, true)} vervalt. De
            huidige afspraak blijft gelden.
          </p>
        )}
        {action === "retryChange" && (
          <p>
            De app controleert eerst de actuele providerafspraak. Alleen een
            aantoonbaar overeenkomende wijziging wordt opnieuw verwerkt.
          </p>
        )}
        <ReasonField value={reason} onChange={setReason} />
        <div className="customer-actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              review && action === "edit" ? setReview(false) : setAction(null)
            }
          >
            {review && action === "edit" ? "Terug naar aanpassen" : "Annuleren"}
          </Button>
          {action === "edit" && !review ? (
            <Button
              disabled={
                busy ||
                !form?.plan_code ||
                !form.seats ||
                form.price_override_cents == null ||
                reason.trim().length < 3 ||
                (!!before?.provider_subscription_id && !form.sync_provider)
              }
              onClick={() => void checkEffect()}
            >
              Effect controleren
            </Button>
          ) : (
            <Button
              disabled={
                busy ||
                reason.trim().length < 3 ||
                (action === "trial" &&
                  (!Number.isInteger(days) || days < 1 || days > 365))
              }
              variant={action === "cancel" ? "danger" : "primary"}
              onClick={() => void save()}
            >
              {busy ? "Opslaan…" : "Wijziging bevestigen"}
            </Button>
          )}
        </div>
      </Modal>
    </section>
  );
}
