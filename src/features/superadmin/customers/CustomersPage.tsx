import { t, useLanguage } from '@/i18n';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import {
  listCustomers,
  createCustomer,
  sendCustomerInvitation,
  invitationDeliveryMessage,
  type CustomerDossier,
  type CreateCustomerInput,
} from "@/api/superadminCustomers";
import { getPlans } from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Modal } from "@/components/modal/Modal";
import { PageHeader } from "@/components/layout/PageHeader";
import { CustomerBadge, Notice, ReasonField, State, date } from "./customer-ui";

export default function CustomersPage() {
  useLanguage();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const q = params.get("q") || "";
  const debouncedQuery = useDebouncedValue(q, 250);
  const status = params.get("status") || "";
  const attention = params.get("attention") === "true";
  const offset = Number(params.get("offset")) || 0;
  const customers = useQuery({
    queryKey: ["customers", debouncedQuery, status, attention, offset],
    queryFn: ({ signal }) =>
      listCustomers({ q: debouncedQuery, status, attention, offset }, signal),
    enabled: q === debouncedQuery,
  });
  function filter(key: string, value: string) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "offset") next.delete("offset");
        return next;
      },
      { replace: true },
    );
  }
  useEffect(() => {
    if (customers.data)
      window.scrollTo(
        0,
        Number(sessionStorage.getItem("wi-customer-scroll") || "0"),
      );
  }, [customers.data]);
  return (
    <main className="wi-page" data-page="customers">
      <PageHeader
        title={t("Klanten")}
        description={t("Vind een klant en zie direct wat aandacht vraagt.")}
      >
        <Button onClick={() => setCreating(true)}>
          <Plus size={17} />{t(" Nieuwe klant")}</Button>
      </PageHeader>
      <div className="customer-toolbar">
        <label className="wi-field">{t("Zoeken")}<Input
            aria-label={t("Klanten zoeken")}
            placeholder={t("Bedrijf, contact of klantnummer")}
            value={q}
            onChange={(event) => filter("q", event.target.value)}
          />
        </label>
        <label className="wi-field">{t("Status")}<select
            value={status}
            onChange={(event) => filter("status", event.target.value)}
          >
            <option value="">{t("Alle statussen")}</option>
            <option value="trial">{t("Proefperiode")}</option>
            <option value="active">{t("Actief")}</option>
            <option value="past_due">{t("Betaling controleren")}</option>
            <option value="suspended">{t("Gepauzeerd")}</option>
            <option value="cancelled">{t("Beëindigd")}</option>
          </select>
        </label>
        <label className="customer-checkbox">
          <input
            type="checkbox"
            checked={attention}
            onChange={(event) =>
              filter("attention", event.target.checked ? "true" : "")
            }
          />{" "}{t("Alleen aandachtspunten")}</label>
      </div>
      <State
        loading={customers.isPending}
        error={customers.error}
        onRetry={() => void customers.refetch()}
      >
        {customers.data && (
          <section className="wi-panel">
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead>
                  <tr>
                    <th>{t("Klant")}</th>
                    <th>{t("Contactpersoon")}</th>
                    <th>{t("Abonnement")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Aandacht")}</th>
                    <th>
                      <span className="sr-only">{t("Openen")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {customers.data.items.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <Link
                          className="customer-link customer-name"
                          to={`/superadmin/tenant/${customer.id}/profile`}
                          state={{
                            customerList: `/superadmin/klanten?${params}`,
                          }}
                          onClick={() =>
                            sessionStorage.setItem(
                              "wi-customer-scroll",
                              String(window.scrollY),
                            )
                          }
                        >
                          {customer.name}
                          <small>{customer.id.slice(0, 8)}</small>
                        </Link>
                      </td>
                      <td>
                        <span className="customer-name">
                          {customer.contact_person || t("Nog niet ingevuld")}
                          <small>{customer.email || t("Geen e-mailadres")}</small>
                        </span>
                      </td>
                      <td>{customer.plan_code || t("Niet beschikbaar")}</td>
                      <td>
                        <CustomerBadge status={customer.status} />
                      </td>
                      <td>
                        {customer.attention.length
                          ? customer.attention[0].label
                          : t("Geen aandachtspunten")}
                      </td>
                      <td>
                        <Link
                          aria-label={t("{value0} openen", { value0: customer.name })}
                          className="customer-link"
                          to={`/superadmin/tenant/${customer.id}/profile`}
                          state={{
                            customerList: `/superadmin/klanten?${params}`,
                          }}
                        >{t("Openen")}</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {customers.data.items.length === 0 && (
              <div className="customer-list-empty">
                <Search size={24} />
                <h2>{t("Geen klanten gevonden")}</h2>
                <p>{t("Pas de zoekopdracht aan of wis de filters.")}</p>
                <Button variant="secondary" onClick={() => setParams({})}>{t("Filters wissen")}</Button>
              </div>
            )}
            <div className="customer-panel-body customer-heading">
              <span>
                {customers.data.total}{t(" klanten · bijgewerkt")}{" "}
                {date(customers.data.generated_at, true)}
              </span>
              <div className="wi-actions">
                <Button
                  variant="secondary"
                  disabled={offset === 0}
                  onClick={() =>
                    filter("offset", String(Math.max(0, offset - 100)))
                  }
                >{t("Vorige")}</Button>
                <Button
                  variant="secondary"
                  disabled={offset + 100 >= customers.data.total}
                  onClick={() => filter("offset", String(offset + 100))}
                >{t("Volgende")}</Button>
              </div>
            </div>
          </section>
        )}
      </State>
      {creating && <CreateCustomerWizard onClose={() => setCreating(false)} />}
    </main>
  );
}

export function CreateCustomerWizard({ onClose }: { onClose: () => void }) {
  useLanguage();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const plans = useQuery({ queryKey: ["commercial-plans"], queryFn: getPlans });
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<CreateCustomerInput>({
    name: "",
    contact_person: "",
    admin_email: "",
    access: "trial",
    plan_code: "",
    trial_days: 14,
    billing_cycle: "monthly",
    reason: "",
    request_key: crypto.randomUUID(),
  });
  const [send, setSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<CustomerDossier | null>(null);
  const [message, setMessage] = useState("");
  const submitLock = useRef(false);
  const set = <K extends keyof CreateCustomerInput>(
    key: K,
    value: CreateCustomerInput[K],
  ) => setForm((previous) => ({ ...previous, [key]: value }));
  const chosenPlan = plans.data?.find((plan) => plan.code === form.plan_code);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setError(null);
    let customerCreated = false;
    try {
      const result = await createCustomer(form);
      customerCreated = true;
      setCreated(result);
      setMessage(t("Klant aangemaakt. De uitnodiging is nog niet verstuurd."));
      if (send) {
        const invitation = result.users.find((user) => user.invitation_id);
        if (invitation?.invitation_id) {
          const delivery = await sendCustomerInvitation(
            result.customer.id,
            invitation.invitation_id,
            {
              reason: form.reason,
              expected_revision: result.customer.revision,
            },
          );
          setMessage(
            t("Klant aangemaakt. {value0}", { value0: invitationDeliveryMessage(delivery) }),
          );
        }
      }
    } catch (failure) {
      setError(failure);
      if (customerCreated)
        setMessage(t("Klant aangemaakt; verzending is niet bevestigd. Volg de uitnodiging op in het klantdossier."));
    } finally {
      if (customerCreated) {
        try {
          await Promise.all([
            cache.invalidateQueries({ queryKey: ["customers"] }),
            cache.invalidateQueries({ queryKey: ["customers-attention"] }),
            cache.invalidateQueries({ queryKey: ["commercial-overview"] }),
          ]);
        } catch (failure) {
          setError((previous) => previous ?? failure);
        }
      }
      setBusy(false);
      submitLock.current = false;
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={created ? t("Klant aangemaakt") : t("Nieuwe klant · stap {value0} van 3", { value0: step })}
    >
      <Notice error={error} message={created ? message : null} />
      {created ? (
        <>
          <h3>{created.customer.name}</h3>
          <p>{t("Het klantdossier bevat de bedrijfsgegevens, het abonnement en de eerste beheerder.")}</p>
          <Button
            onClick={() =>
              navigate(
                `/superadmin/tenant/${created.customer.id}/profile?tab=users`,
              )
            }
          >{t("Open klantdossier")}</Button>
        </>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
          <ol className="customer-stepper">
            <li aria-current={step === 1 ? "step" : undefined}>{t("1. Bedrijf")}</li>
            <li aria-current={step === 2 ? "step" : undefined}>{t("2. Toegang")}</li>
            <li aria-current={step === 3 ? "step" : undefined}>{t("3. Controleren")}</li>
          </ol>
          {step === 1 && (
            <div className="customer-form-grid">
              <label className="wi-field full">{t("Bedrijfsnaam")}<Input
                  autoFocus
                  required
                  minLength={2}
                  maxLength={100}
                  value={form.name}
                  onChange={(event) => set("name", event.target.value)}
                />
              </label>
              <label className="wi-field">{t("Contactpersoon / eerste beheerder")}<Input
                  required
                  minLength={2}
                  value={form.contact_person}
                  onChange={(event) =>
                    set("contact_person", event.target.value)
                  }
                />
              </label>
              <label className="wi-field">{t("E-mailadres beheerder")}<Input
                  type="email"
                  required
                  value={form.admin_email}
                  onChange={(event) => set("admin_email", event.target.value)}
                />
              </label>
              <p className="customer-subtle full">{t("Factuuradres en aanvullende bedrijfsgegevens kun je later invullen. Een bestaand account behoudt zijn eigen wachtwoord.")}</p>
            </div>
          )}
          {step === 2 && (
            <State
              loading={plans.isPending}
              error={plans.error}
              onRetry={() => void plans.refetch()}
            >
              <div className="customer-form-grid">
                <label className="customer-radio">
                  <input
                    type="radio"
                    name="access"
                    checked={form.access === "trial"}
                    onChange={() => set("access", "trial")}
                  />{" "}{t("Proefperiode")}</label>
                <label className="customer-radio">
                  <input
                    type="radio"
                    name="access"
                    checked={form.access === "agreement"}
                    onChange={() => set("access", "agreement")}
                  />{" "}{t("Bestaande afspraak")}</label>
                <label className="wi-field full">{t("Abonnement")}<select
                    required
                    value={form.plan_code}
                    onChange={(event) => set("plan_code", event.target.value)}
                  >
                    <option value="">{t("Kies een abonnement")}</option>
                    {plans.data
                      ?.filter((plan) => plan.is_active)
                      .map((plan) => (
                        <option key={plan.code} value={plan.code}>
                          {plan.name}
                        </option>
                      ))}
                  </select>
                </label>
                {form.access === "trial" && (
                  <label className="wi-field">{t("Proefperiode in dagen")}<Input
                      type="number"
                      min={1}
                      max={365}
                      required
                      value={form.trial_days}
                      onChange={(event) =>
                        set("trial_days", Number(event.target.value))
                      }
                    />
                  </label>
                )}
                <label className="wi-field">{t("Factuurperiode")}<select
                    value={form.billing_cycle}
                    onChange={(event) =>
                      set(
                        "billing_cycle",
                        event.target.value as "monthly" | "yearly",
                      )
                    }
                  >
                    <option value="monthly">{t("Maandelijks")}</option>
                    <option value="yearly">{t("Jaarlijks")}</option>
                  </select>
                </label>
                <p className="customer-subtle full">{t("De klant start met één gebruikersplaats. Je beheert aanvullende plaatsen en betaalafspraken in het klantdossier.")}</p>
              </div>
            </State>
          )}
          {step === 3 && (
            <>
              <dl className="customer-summary">
                <div>
                  <dt>{t("Bedrijf")}</dt>
                  <dd>{form.name}</dd>
                </div>
                <div>
                  <dt>{t("Beheerder")}</dt>
                  <dd>
                    {form.contact_person} · {form.admin_email}
                  </dd>
                </div>
                <div>
                  <dt>{t("Abonnement")}</dt>
                  <dd>
                    {chosenPlan?.name || form.plan_code} ·{" "}
                    {form.billing_cycle === "monthly"
                      ? t("maandelijks")
                      : t("jaarlijks")}
                  </dd>
                </div>
                <div>
                  <dt>{t("Toegang")}</dt>
                  <dd>
                    {form.access === "trial"
                      ? t("{value0} dagen proefperiode vanaf aanmaken", { value0: form.trial_days })
                      : t("Actief volgens bestaande afspraak")}
                  </dd>
                </div>
              </dl>
              <ReasonField
                value={form.reason}
                onChange={(value) => set("reason", value)}
              />
              <label className="customer-checkbox">
                <input
                  type="checkbox"
                  checked={send}
                  onChange={(event) => setSend(event.target.checked)}
                />{" "}{t("Na aanmaken de uitnodiging versturen naar ")}{form.admin_email}
              </label>
            </>
          )}
          <div className="customer-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => (step === 1 ? onClose() : setStep(step - 1))}
            >
              {step === 1 ? t("Annuleren") : t("Terug")}
            </Button>
            <Button
              type="submit"
              disabled={
                busy ||
                (step === 2 && (!chosenPlan || plans.isError)) ||
                (step === 3 && form.reason.trim().length < 3)
              }
            >
              {busy
                ? t("Klant wordt aangemaakt…")
                : step === 3
                  ? t("Klant aanmaken")
                  : t("Verder")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
