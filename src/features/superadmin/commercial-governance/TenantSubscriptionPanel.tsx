import { t, useLanguage } from '@/i18n';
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
  get edit() { return t("Abonnement wijzigen"); },
  get trial() { return t("Proefperiode verlengen"); },
  get suspend() { return t("Toegang pauzeren"); },
  get reactivate() { return t("Toegang heractiveren"); },
  get cancel() { return t("Lokale toegang beëindigen"); },
  get cancelProvider() { return t("Terugkerende betaling beëindigen"); },
  get cancelChange() { return t("Geplande wijziging annuleren"); },
  get retryChange() { return t("Providerwijziging opnieuw controleren"); },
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
  useLanguage();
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
          ? t("De wijzigingsopdracht vraagt controle. De providerwijziging is nog niet bevestigd.")
          : changed?.pending_change
            ? t("De wijziging is gepland. De huidige afspraak blijft gelden tot verwerking op de ingangsdatum.")
            : t("Actie geregistreerd. De actuele afspraak en eventuele vervolgactie staan hieronder."),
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
      setError(new Error(t("Kies een toekomstige ingangsdatum.")));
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
        error={new Error(t("Abonnementsgegevens zijn niet beschikbaar."))}
        onRetry={() => void onRefresh()}
      />
    );
  const period =
    subscription.interval === "yearly"
      ? t("jaar")
      : subscription.interval === "monthly"
        ? t("maand")
        : t("onbekende periode");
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
        <h2>{t("Abonnement")}</h2>
        <CustomerBadge status={subscription.status} />
      </div>
      <Notice message={message} />
      <div className="wi-grid-2">
        <dl className="customer-summary">
          <div>
            <dt>{t("Plan")}</dt>
            <dd>
              {subscription.plan_name ||
                subscription.plan_code ||
                t("Niet beschikbaar")}
            </dd>
          </div>
          <div>
            <dt>{t("Afgesproken gebruikers")}</dt>
            <dd>{subscription.seats ?? t("Niet beschikbaar")}</dd>
          </div>
          <div>
            <dt>{t("Contracttotaal")}</dt>
            <dd>
              {money(subscription.amount_cents, subscription.currency || "EUR")}{" "}
              / {period}
            </dd>
          </div>
          <div>
            <dt>{t("Toegang")}</dt>
            <dd>
              {{
                full_access: t("Actief"),
                read_only: t("Alleen lezen"),
                suspended: t("Gepauzeerd"),
                blocked: t("Geblokkeerd"),
              }[subscription.access_mode || ""] ||
                subscription.access_mode ||
                t("Niet beschikbaar")}
            </dd>
          </div>
          <div>
            <dt>{t("Proefperiode tot")}</dt>
            <dd>{date(subscription.trial_ends_at)}</dd>
          </div>
          <div>
            <dt>{t("Huidige periode")}</dt>
            <dd>
              {date(subscription.current_period_start)} –{" "}
              {date(subscription.current_period_end)}
            </dd>
          </div>
        </dl>
        <div>
          <h3>{t("Betaalafspraak")}</h3>
          <p>
            {subscription.billing_provider === "mollie"
              ? t("Mollie beheert de betaalafspraak. Een lokale toegangsactie wijzigt of beëindigt die betaalafspraak niet.")
              : t("Deze afspraak wordt lokaal beheerd. Een opgeslagen bedrag is geen bewijs van betaling.")}
          </p>
          <p className="customer-subtle">{t("Wijzigingen tonen eerst het verschil en worden met je reden opgeslagen.")}</p>
          <Button onClick={() => open("edit")}>{t("Wijziging voorbereiden")}</Button>
        </div>
      </div>
      {subscription.pending_change && (
        <div className="customer-alert">
          <h3>
            {subscription.pending_change.action === "expire_access"
              ? t("Beëindiging bevestigd")
              : subscription.pending_change.status === "needs_review"
                ? t("Wijziging vraagt controle")
                : t("Geplande wijziging")}
          </h3>
          <p>
            {subscription.pending_change.action === "expire_access"
              ? t("De terugkerende betaling is beëindigd. De lokale toegang eindigt op")
              : t("Ingangsdatum:")}{" "}
            {date(subscription.pending_change.effective_at, true)}
          </p>
          <p>{subscription.pending_change.reason}</p>
          {subscription.pending_change.error_code && (
            <p>{t("Controle: ")}{subscription.pending_change.error_code}</p>
          )}
          <div className="customer-actions">
            {subscription.pending_change.status === "pending" &&
              subscription.pending_change.action !== "expire_access" && (
                <Button
                  variant="secondary"
                  onClick={() => open("cancelChange")}
                >{t("Geplande wijziging annuleren")}</Button>
              )}
            {subscription.pending_change.status === "needs_review" && (
              <Button variant="secondary" onClick={() => open("retryChange")}>{t("Opnieuw controleren")}</Button>
            )}
          </div>
        </div>
      )}
      {subscription.provider_subscription_id &&
        !subscription.cancel_at_period_end && (
          <Button variant="secondary" onClick={() => open("cancelProvider")}>{t("Terugkerende betaling beëindigen")}</Button>
        )}
      <details>
        <summary>{t("Toegang en proefperiode beheren")}</summary>
        <div className="customer-actions">
          {["trial", "trialing", "expired"].includes(subscription.status) && (
            <Button variant="secondary" onClick={() => open("trial")}>{t("Proefperiode verlengen")}</Button>
          )}
          {subscription.status !== "suspended" && (
            <Button variant="secondary" onClick={() => open("suspend")}>{t("Toegang pauzeren")}</Button>
          )}
          {["suspended", "cancelled", "expired", "past_due"].includes(
            subscription.status,
          ) && (
            <Button variant="secondary" onClick={() => open("reactivate")}>{t("Heractiveren")}</Button>
          )}
          <Button variant="danger" onClick={() => open("cancel")}>{t("Toegang beëindigen")}</Button>
        </div>
      </details>
      <Modal
        open={action !== null}
        onClose={() => {
          if (!busy) setAction(null);
        }}
        title={
          action ? t("{value0} · {value1}", { value0: actionLabels[action], value1: tenantName || tenantId }) : ""
        }
      >
        <Notice error={error} />
        {error && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void compareLatest()}
          >{t("Actuele gegevens ophalen en opnieuw vergelijken")}</Button>
        )}
        {action === "edit" && form && !review && (
          <State
            loading={plans.isPending}
            error={plans.error}
            onRetry={() => void plans.refetch()}
          >
            <div className="customer-form-grid">
              <label className="wi-field">{t("Abonnement")}<select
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
              <label className="wi-field">{t("Periode")}<select
                  value={form.billing_cycle}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      billing_cycle: event.target.value as "monthly" | "yearly",
                    })
                  }
                >
                  <option value="monthly">{t("Maandelijks")}</option>
                  <option value="yearly">{t("Jaarlijks")}</option>
                </select>
              </label>
              <label className="wi-field">{t("Afgesproken / gefactureerde gebruikers")}<Input
                  type="number"
                  min={1}
                  required
                  value={form.seats ?? ""}
                  onChange={(event) =>
                    setForm({ ...form, seats: Number(event.target.value) })
                  }
                />
              </label>
              <label className="wi-field">{t("Contracttotaal per periode (")}{subscription.currency || t("EUR")})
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
              <label className="wi-field">{t("Ingangsdatum")}<select
                  value={dateMode}
                  onChange={(event) =>
                    setDateMode(event.target.value as "now" | "later")
                  }
                >
                  <option value="now">{t("Direct na bevestiging")}</option>
                  <option value="later">{t("Op een toekomstige datum")}</option>
                </select>
              </label>
              {dateMode === "later" && (
                <label className="wi-field">{t("Datum en tijd (lokale tijd)")}<Input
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
                />{" "}{t("Deze wijziging ook bij de betaalprovider doorvoeren. Het providerbedrag wordt vóór bevestiging gecontroleerd.")}</label>
            )}
          </State>
        )}
        {action === "trial" && (
          <label className="wi-field">{t("Extra dagen")}<Input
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
                  <th>{t("Onderdeel")}</th>
                  <th>{t("Huidig")}</th>
                  <th>{t("Voorgesteld")}</th>
                </tr>
              </thead>
              <tbody>
                {action === "edit" ? (
                  <>
                    <tr>
                      <th>{t("Abonnement")}</th>
                      <td>{before.plan_name || before.plan_code}</td>
                      <td>
                        {plans.data?.find(
                          (plan) => plan.code === form.plan_code,
                        )?.name || form.plan_code}
                      </td>
                    </tr>
                    <tr>
                      <th>{t("Gebruikers")}</th>
                      <td>{before.seats ?? t("Onbekend")}</td>
                      <td>{form.seats}</td>
                    </tr>
                    <tr>
                      <th>{t("Contracttotaal")}</th>
                      <td>
                        {money(before.amount_cents, before.currency || "EUR")} /{" "}
                        {period}
                      </td>
                      <td>
                        {money(
                          form.price_override_cents,
                          before.currency || "EUR",
                        )}{" "}
                        / {form.billing_cycle === "monthly" ? t("maand") : t("jaar")}
                      </td>
                    </tr>
                    <tr>
                      <th>{t("Ingang")}</th>
                      <td>{t("Huidige afspraak")}</td>
                      <td>
                        {dateMode === "later"
                          ? date(effectiveDate, true)
                          : t("Direct na bevestiging")}
                      </td>
                    </tr>
                  </>
                ) : action === "trial" ? (
                  <tr>
                    <th>{t("Proefeinde")}</th>
                    <td>{date(before.trial_ends_at, true)}</td>
                    <td>{date(newEnd, true)}</td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <th>{t("Toegang")}</th>
                      <td>{customerStatusLabel(before.status)}</td>
                      <td>
                        {action === "suspend"
                          ? t("Gepauzeerd")
                          : action === "reactivate"
                            ? t("Actief")
                            : t("Beëindigd")}
                      </td>
                    </tr>
                    <tr>
                      <th>{t("Betaalafspraak")}</th>
                      <td>{before.billing_provider || t("Onbekend")}</td>
                      <td>{t("Niet gewijzigd door deze toegangsactie")}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          )}
        {providerPreview && action === "edit" && review && (
          <div className="customer-alert">
            <strong>{t("Gecontroleerd bij de betaalprovider")}</strong>
            <p>
              {money(
                providerPreview.before_amount_cents,
                providerPreview.currency,
              )}{" "}
              →{" "}
              {money(
                providerPreview.after_amount_cents,
                providerPreview.currency,
              )}{" "}{t("inclusief ")}{providerPreview.vat_percent}{t("% btw per nieuwe facturatieperiode.")}</p>
            <small>{t("Gecontroleerd op ")}{date(providerPreview.generated_at, true)}{t(". Bij verwerking wordt de afspraak opnieuw gecontroleerd.")}</small>
          </div>
        )}
        {action === "cancelProvider" && (
          <p>{t("De provider stopt toekomstige incasso's. De lokale toegang blijft behouden tot het einde van de vastgelegde betaalde periode:")}{" "}
            <strong>{date(before?.current_period_end, true)}</strong>{t(". Er wordt geen terugbetaling uitgevoerd.")}</p>
        )}
        {action === "cancelChange" && (
          <p>{t("De nog niet verwerkte wijziging van")}{" "}
            {date(before?.pending_change?.effective_at, true)}{t(" vervalt. De huidige afspraak blijft gelden.")}</p>
        )}
        {action === "retryChange" && (
          <p>{t("De app controleert eerst de actuele providerafspraak. Alleen een aantoonbaar overeenkomende wijziging wordt opnieuw verwerkt.")}</p>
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
            {review && action === "edit" ? t("Terug naar aanpassen") : t("Annuleren")}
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
            >{t("Effect controleren")}</Button>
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
              {busy ? t("Opslaan…") : t("Wijziging bevestigen")}
            </Button>
          )}
        </div>
      </Modal>
    </section>
  );
}
