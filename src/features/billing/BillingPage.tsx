import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  createTenantBillingCheckout,
  getBillingPlans,
  getTenantBillingInvoices,
  getTenantBillingPreview,
  getTenantBillingStatus,
  openTenantInvoice,
  type BillingQuote,
  type CustomerBillingStatus,
} from "@/api/billing";
import {
  invoiceStatusLabel,
  paymentStatusLabel,
} from "@/api/superadminInvoices";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { WorkPhoto } from '@/components/media/WorkPhoto';
import { PaymentMethods } from './PaymentMethods';
import './billing-checkout.css';
import { readBillingSelection } from '@/features/auth/auth-utils';
import {
  CustomerBadge,
  Metric,
  Notice,
  State,
  date,
  money,
} from "@/features/superadmin/customers/customer-ui";

export default function BillingPage() {
  const [tab, setTab] = useState<"subscription" | "invoices">("subscription");
  const current = useQuery({
    queryKey: ["billing-status"],
    queryFn: getTenantBillingStatus,
  });
  const invoices = useQuery({
    queryKey: ["billing-invoices"],
    queryFn: getTenantBillingInvoices,
    enabled: tab === "invoices",
  });
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  async function download(id: string) {
    setDownloadError(null);
    setDownloading(id);
    try {
      await openTenantInvoice(id);
    } catch (error) {
      setDownloadError(error);
    } finally {
      setDownloading(null);
    }
  }
  return (
    <main className="wi-page" data-page="billing">
      <header className="customer-page-heading">
        <div>
          <h1>Abonnement en facturen</h1>
          <p>
            {current.data?.tenant_name || "Uw organisatie"} · actuele afspraken
            en betaalstatus
          </p>
        </div>
        <Link className="customer-link" to="/beheer?tab=bedrijfsgegevens">
          Bedrijfsgegevens
        </Link>
      </header>
      <nav className="wi-tabs" aria-label="Facturatie">
        <button
          type="button"
          className={tab === "subscription" ? "active" : ""}
          onClick={() => setTab("subscription")}
        >
          Abonnement
        </button>
        <button
          type="button"
          className={tab === "invoices" ? "active" : ""}
          onClick={() => setTab("invoices")}
        >
          Facturen
        </button>
      </nav>
      {tab === "subscription" ? (
        <State
          loading={current.isPending}
          error={current.error}
          onRetry={() => void current.refetch()}
        >
          {current.data && (
            <Subscription
              key={`${current.data.tenant_id}-${current.data.revision}`}
              current={current.data}
            />
          )}
        </State>
      ) : (
        <State
          loading={invoices.isPending}
          error={invoices.error}
          onRetry={() => void invoices.refetch()}
        >
          <section className="wi-panel customer-panel-body">
            <h2>Facturen</h2>
            <Notice error={downloadError} />
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead>
                  <tr>
                    <th>Nummer</th>
                    <th>Datum</th>
                    <th>Vervaldatum</th>
                    <th>Bedrag incl. btw</th>
                    <th>Document</th>
                    <th>Betaling</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.data?.items.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.number}</td>
                      <td>{date(invoice.issue_date)}</td>
                      <td>{date(invoice.due_date)}</td>
                      <td>{money(invoice.total_cents, invoice.currency)}</td>
                      <td>{invoiceStatusLabel(invoice.status)}</td>
                      <td>{paymentStatusLabel(invoice.payment_status)}</td>
                      <td>
                        <Button
                          variant="ghost"
                          disabled={downloading === invoice.id}
                          onClick={() => void download(invoice.id)}
                        >
                          {downloading === invoice.id ? "Openen…" : "Open PDF"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {invoices.data?.items.length === 0 && (
              <p>Er zijn nog geen facturen voor uw organisatie.</p>
            )}
          </section>
        </State>
      )}
    </main>
  );
}

function Subscription({ current }: { current: CustomerBillingStatus }) {
  const plans = useQuery({
    queryKey: ["billing-plans", current.tenant_id],
    queryFn: getBillingPlans,
  });
  const subscription = current.subscription;
  const initialSelection = readBillingSelection(window.location.search);
  const [seats, setSeats] = useState(
    Math.max(initialSelection.seats || subscription.seats || 1, current.users_count),
  );
  const [cycle, setCycle] = useState<"monthly" | "yearly">(
    initialSelection.cycle || subscription.billing_cycle || "monthly",
  );
  const [quote, setQuote] = useState<BillingQuote | null>(null);
  const [terms, setTerms] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  function reset() {
    setQuote(null);
    setTerms(false);
    setRecurring(false);
    setError(null);
    setPaymentId(null);
    setRequestKey(crypto.randomUUID());
  }
  async function calculate() {
    setBusy(true);
    setError(null);
    try {
      setQuote(await getTenantBillingPreview({ seats, billing_cycle: cycle }));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function checkout() {
    if (!quote || busy || !terms || !recurring) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createTenantBillingCheckout({
        seats: quote.seats,
        billing_cycle: quote.billing_cycle,
        expected_total_cents: quote.total_cents,
        expected_revision: quote.revision,
        request_key: requestKey,
        accepted_terms: terms,
        accepted_recurring_payment: recurring,
      });
      setPaymentId(result.payment_id);
      if (!result.checkout_url)
        throw new Error(
          "De betaalpagina is nog niet bevestigd. Controleer eerst de betaalstatus.",
        );
      const url = new URL(result.checkout_url);
      if (
        url.protocol !== "https:" ||
        !(url.hostname === "mollie.com" || url.hostname.endsWith(".mollie.com"))
      )
        throw new Error(
          "De betaalprovider heeft geen geldige betaalpagina teruggegeven.",
        );
      window.location.assign(url.href);
    } catch (failure) {
      setError(failure);
      if (
        failure instanceof ApiError &&
        failure.details &&
        typeof failure.details === "object"
      ) {
        const details = failure.details as {
          payment_id?: unknown;
          detail?: { payment_id?: unknown };
        };
        const value = details.payment_id ?? details.detail?.payment_id;
        if (typeof value === "string") setPaymentId(value);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="wi-grid-3">
        <Metric
          label="Abonnement"
          value={
            subscription.plan_name ||
            subscription.plan_code ||
            "Niet beschikbaar"
          }
          note={<CustomerBadge status={current.tenant_status} />}
        />
        <Metric
          label="Gebruikersplaatsen"
          value={subscription.seats}
          note={`${current.users_count} gekoppelde gebruikers en uitnodigingen`}
        />
        <Metric
          label={`Contractbedrag${subscription.billing_cycle ? ` per ${subscription.billing_cycle === "monthly" ? "maand" : "jaar"}` : ""}`}
          value={
            subscription.currency
              ? money(subscription.amount_cents, subscription.currency)
              : "Niet beschikbaar"
          }
          note="Bedrag uit de abonnementsadministratie; betaalstatus staat bij de factuur."
        />
      </div>
      <section className="wi-panel customer-panel-body">
        <h2>Huidige afspraak</h2>
        <dl className="customer-summary">
          <div>
            <dt>Proefperiode tot</dt>
            <dd>{date(subscription.trial_ends_at)}</dd>
          </div>
          <div>
            <dt>Lopende periode tot</dt>
            <dd>{date(subscription.current_period_end)}</dd>
          </div>
          <div>
            <dt>Toegang</dt>
            <dd>
              {{
                full_access: "Volledig",
                read_only: "Alleen lezen",
                suspended: "Gepauzeerd",
                blocked: "Geblokkeerd",
                billing_only: "Alleen facturatie",
              }[current.access_mode || ""] ||
                current.access_mode ||
                "Niet beschikbaar"}
            </dd>
          </div>
        </dl>
      </section>
      {subscription.provider_subscription_id ? (
        <section className="wi-panel customer-panel-body">
          <h2>Terugkerend abonnement</h2>
          <p>
            Uw bestaande betaalafspraak is gekoppeld aan de betaalprovider. Neem
            voor een wijziging van plaatsen, prijs of beëindiging contact op met
            uw platformbeheerder. Zo blijft de wijziging gekoppeld aan deze
            betaalafspraak.
          </p>
        </section>
      ) : (
        <section className="wi-panel customer-panel-body wi-checkout-activation">
          <div className="wi-checkout-heading">
          <WorkPhoto kind="workshop" />
          <div><h2>Abonnement activeren</h2>
          <p>
            Controleer eerst het bedrag en de periode. Uw toegang verandert pas
            nadat de betaalprovider de betaling heeft bevestigd.
          </p>
          </div></div>
          <ol className="wi-checkout-steps" aria-label="Stappen bij afrekenen">
            <li aria-current={!quote && !paymentId ? 'step' : undefined}><span>1</span> Abonnement & gegevens</li>
            <li aria-current={quote && !paymentId ? 'step' : undefined}><span>2</span> Controleren</li>
            <li aria-current={paymentId ? 'step' : undefined}><span>3</span> Betalen</li>
          </ol>
          <State
            loading={plans.isPending}
            error={plans.error}
            onRetry={() => void plans.refetch()}
          >
            {plans.data && (
              <>
                {!plans.data.checkout_configured && (
                  <div className="customer-alert">
                    Online betalen is nog niet volledig geconfigureerd. Uw
                    huidige abonnement blijft zichtbaar.
                  </div>
                )}
                <div className="customer-form-grid">
                  <label className="wi-field">
                    Aantal gebruikersplaatsen
                    <Input
                      type="number"
                      min={Math.max(current.users_count, 1)}
                      max={1000}
                      step={1}
                      value={seats}
                      disabled={busy || !!paymentId}
                      onChange={(event) => {
                        setSeats(Number(event.target.value));
                        reset();
                      }}
                    />
                  </label>
                  <fieldset className="wi-checkout-period" disabled={busy || !!paymentId}>
                    <legend>Facturatieperiode</legend>
                    <div className="wi-checkout-period-options">
                    {(['monthly', 'yearly'] as const).map((period) => <label key={period}>
                      <input type="radio" name="billing-period" value={period} checked={cycle === period} onChange={() => {setCycle(period); reset();}} />
                      <strong>{period === 'monthly' ? 'Maandelijks' : 'Jaarlijks'}</strong>
                    </label>)}
                    </div>
                  </fieldset>
                </div>
                <Notice error={error} />
                {paymentId ? (
                  <Link
                    className="customer-link"
                    to={`/billing/success?payment_id=${encodeURIComponent(paymentId)}`}
                  >
                    Controleer dit betaalverzoek
                  </Link>
                ) : quote ? (
                  <div className="customer-review">
                    <h3>Controleer uw keuze</h3>
                    <dl className="customer-summary">
                      <div>
                        <dt>Abonnement</dt>
                        <dd>{quote.plan_name}</dd>
                      </div>
                      <div>
                        <dt>Gebruikersplaatsen</dt>
                        <dd>
                          {quote.seats} ×{" "}
                          {money(quote.unit_amount_cents, quote.currency)}
                        </dd>
                      </div>
                      <div>
                        <dt>Periode</dt>
                        <dd>
                          {quote.billing_cycle === "monthly"
                            ? "Per maand"
                            : "Per jaar"}
                        </dd>
                      </div>
                      <div>
                        <dt>Exclusief btw</dt>
                        <dd>{money(quote.subtotal_cents, quote.currency)}</dd>
                      </div>
                      <div>
                        <dt>Btw {quote.vat_percent}%</dt>
                        <dd>{money(quote.vat_cents, quote.currency)}</dd>
                      </div>
                      <div>
                        <dt>Te betalen</dt>
                        <dd>
                          <strong>
                            {money(quote.total_cents, quote.currency)}
                          </strong>
                        </dd>
                      </div>
                    </dl>
                    <PaymentMethods amountCents={quote.total_cents} currency={quote.currency} />
                    <label className="customer-checkbox">
                      <input
                        type="checkbox"
                        checked={terms}
                        disabled={busy}
                        onChange={(event) => setTerms(event.target.checked)}
                      />{" "}
                      Ik ga akkoord met{" "}
                      {plans.data.terms_url ? (
                        <a
                          href={plans.data.terms_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          de algemene voorwaarden
                        </a>
                      ) : (
                        "de overeengekomen algemene voorwaarden"
                      )}
                      .
                    </label>
                    <label className="customer-checkbox">
                      <input
                        type="checkbox"
                        checked={recurring}
                        disabled={busy}
                        onChange={(event) => setRecurring(event.target.checked)}
                      />{" "}
                      Ik geef toestemming voor een terugkerende betaling van{" "}
                      {money(quote.total_cents, quote.currency)}{" "}
                      {quote.billing_cycle === "monthly"
                        ? "per maand"
                        : "per jaar"}
                      .
                    </label>
                    <div className="customer-actions">
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={reset}
                      >
                        Keuze aanpassen
                      </Button>
                      <Button
                        disabled={
                          busy ||
                          !terms ||
                          !recurring ||
                          !plans.data.checkout_configured
                        }
                        onClick={() => void checkout()}
                      >
                        {busy
                          ? "Betaalpagina voorbereiden…"
                          : `Betaal ${money(quote.total_cents, quote.currency)} via Mollie`}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="customer-actions">
                    <Button
                      disabled={
                        busy ||
                        !Number.isInteger(seats) ||
                        seats < Math.max(current.users_count, 1)
                      }
                      onClick={() => void calculate()}
                    >
                      {busy ? "Berekenen…" : "Bedrag controleren"}
                    </Button>
                  </div>
                )}
              </>
            )}
          </State>
        </section>
      )}
    </>
  );
}
