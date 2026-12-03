import { t, useLanguage, getLanguage } from '@/i18n';
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  createTenantBillingCheckout,
  getBillingPlans,
  getTenantBillingInvoices,
  getTenantBillingPreview,
  getTenantBillingStatus,
  openTenantInvoice,
  type BillingQuote,
  type BillingCheckoutRequest,
  type CustomerBillingStatus,
} from "@/api/billing";
import {
  invoiceStatusLabel,
  paymentStatusLabel,
} from "@/api/superadminInvoices";
import { ApiError } from "@/api/client";
import { canAcceptLegalSet, legalDocument } from '@/api/legal';
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { WorkPhoto } from '@/components/media/WorkPhoto';
import { PaymentMethods } from './PaymentMethods';
import { LegalDocuments } from './LegalDocuments';
import { OrderConfirmationDetails } from './OrderConfirmationDetails';
import './billing-checkout.css';
import { readBillingSelection } from '@/features/auth/auth-utils';
import { languageUrl } from '@/i18n/language';
import {
  CustomerBadge,
  Metric,
  Notice,
  State,
  date,
  money,
} from "@/features/superadmin/customers/customer-ui";

export default function BillingPage() {
  useLanguage();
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
          <h1>{t("Abonnement en facturen")}</h1>
          <p>
            {current.data?.tenant_name || t("Uw organisatie")}{t(" · actuele afspraken en betaalstatus")}</p>
        </div>
        <Link className="customer-link" to="/beheer?tab=bedrijfsgegevens">{t("Bedrijfsgegevens")}</Link>
      </header>
      <nav className="wi-tabs" aria-label={t("Facturatie")}>
        <button
          type="button"
          className={tab === "subscription" ? "active" : ""}
          onClick={() => setTab("subscription")}
        >{t("Abonnement")}</button>
        <button
          type="button"
          className={tab === "invoices" ? "active" : ""}
          onClick={() => setTab("invoices")}
        >{t("Facturen")}</button>
      </nav>
      {tab === "subscription" ? (
        <State
          loading={current.isPending}
          error={current.error}
          onRetry={() => void current.refetch()}
        >
          {current.data && (
            <Subscription
              key={`${current.data.tenant_id}-${current.data.revision}-${current.data.latest_payment?.payment_id || ''}-${current.data.latest_payment?.status || ''}`}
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
            <h2>{t("Facturen")}</h2>
            <Notice error={downloadError} />
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead>
                  <tr>
                    <th>{t("Nummer")}</th>
                    <th>{t("Datum")}</th>
                    <th>{t("Vervaldatum")}</th>
                    <th>{t("Bedrag incl. btw")}</th>
                    <th>{t("Document")}</th>
                    <th>{t("Betaling")}</th>
                    <th>{t("PDF")}</th>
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
                          {downloading === invoice.id ? t("Openen…") : t("Open PDF")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {invoices.data?.items.length === 0 && (
              <p>{t("Er zijn nog geen facturen voor uw organisatie.")}</p>
            )}
          </section>
        </State>
      )}
    </main>
  );
}

function Subscription({ current }: { current: CustomerBillingStatus }) {
  useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const subscription = current.subscription;
  const existingPayment = current.latest_payment && [
    'prepared', 'processing', 'open', 'pending', 'authorized',
    'payment_confirmed', 'reconciliation_required', 'paid',
  ].includes(current.latest_payment.status) ? current.latest_payment : null;
  const plans = useQuery({
    queryKey: ["billing-plans", current.tenant_id],
    queryFn: getBillingPlans,
    enabled: !subscription.provider_subscription_id && !existingPayment,
  });
  const initialSelection = readBillingSelection(window.location.search);
  const [seats, setSeats] = useState(
    Math.max(initialSelection.seats || subscription.seats || 1, current.users_count),
  );
  const [cycle, setCycle] = useState<"monthly" | "yearly">(
    initialSelection.cycle || subscription.billing_cycle || "monthly",
  );
  const [quote, setQuote] = useState<BillingQuote | null>(null);
  const [terms, setTerms] = useState(false);
  const [business, setBusiness] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const checkoutAttempt = useRef<BillingCheckoutRequest | null>(null);
  const receiptToCheck = paymentId || existingPayment?.payment_id;
  const paymentConfirmed = existingPayment?.status === 'paid' || existingPayment?.status === 'payment_confirmed';
  // These API sources are the stored net contract total (an override or net
  // unit price × seats). An absent/unknown source must not invent a VAT basis.
  const netContractAmount = subscription.amount_cents !== null
    && ['subscription', 'tenant_override'].includes(subscription.pricing_source || '');
  function reset() {
    setQuote(null);
    setTerms(false);
    setBusiness(false);
    setRecurring(false);
    setError(null);
    setPaymentId(null);
    setRequestKey(crypto.randomUUID());
    checkoutAttempt.current = null;
  }
  function updateSelection(nextSeats: number, nextCycle: "monthly" | "yearly") {
    setSeats(nextSeats);
    setCycle(nextCycle);
    const url = new URL(window.location.href);
    url.searchParams.set('billing_cycle', nextCycle);
    url.searchParams.delete('cycle');
    // Keep the last valid seat choice while the number input is being edited.
    if (Number.isInteger(nextSeats) && nextSeats >= Math.max(current.users_count, 1) && nextSeats <= 1000) {
      url.searchParams.set('seats', String(nextSeats));
    }
    void navigate(url.pathname + url.search + url.hash, { replace: true, state: location.state });
    reset();
  }
  async function calculate() {
    if (subscription.provider_subscription_id || receiptToCheck) return;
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
    if (subscription.provider_subscription_id || receiptToCheck || !quote || busy || !terms || !business || !recurring || !canAcceptLegalSet(quote.legal)
      || !quote.legal.version || !quote.legal.manifest_sha256) return;
    setBusy(true);
    setError(null);
    try {
      // Reusing an uncertain attempt must preserve the exact accepted payload,
      // including its language, even if the interface language has changed.
      checkoutAttempt.current ??= {
        seats: quote.seats,
        billing_cycle: quote.billing_cycle,
        expected_total_cents: quote.total_cents,
        expected_revision: quote.revision,
        request_key: requestKey,
        accepted_terms: terms,
        accepted_recurring_payment: recurring,
        accepted_business_order: business,
        accepted_legal_version: quote.legal.version,
        accepted_legal_digest: quote.legal.manifest_sha256,
        language: getLanguage(),
      };
      const result = await createTenantBillingCheckout(checkoutAttempt.current);
      setPaymentId(result.payment_id);
      if (!result.checkout_url)
        throw new Error(
          t("De betaalpagina is nog niet bevestigd. Controleer eerst de betaalstatus."),
        );
      const url = new URL(result.checkout_url);
      if (
        url.protocol !== "https:" ||
        !(url.hostname === "mollie.com" || url.hostname.endsWith(".mollie.com"))
      )
        throw new Error(
          t("De betaalprovider heeft geen geldige betaalpagina teruggegeven."),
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
          code?: unknown;
          payment_id?: unknown;
          detail?: { code?: unknown; payment_id?: unknown };
        };
        const value = details.payment_id ?? details.detail?.payment_id;
        if (typeof value === "string") setPaymentId(value);
        const code = details.code ?? details.detail?.code;
        if (code === 'BILLING_LEGAL_CHANGED' || code === 'BILLING_LEGAL_ACCEPTANCE_REQUIRED') {
          setQuote(null);
          setTerms(false);
          setBusiness(false);
          setRecurring(false);
          setRequestKey(crypto.randomUUID());
          checkoutAttempt.current = null;
          setError(new Error(t('De voorwaarden bij deze bestelling zijn gewijzigd. Controleer het bedrag en de nieuwe versie opnieuw voordat u akkoord gaat.')));
          void plans.refetch();
        }
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="wi-grid-3">
        <Metric
          label={t("Abonnement")}
          value={
            subscription.plan_name ||
            subscription.plan_code ||
            t("Niet beschikbaar")
          }
          note={<CustomerBadge status={current.tenant_status} />}
        />
        <Metric
          label={t("Gebruikersplaatsen")}
          value={subscription.seats}
          note={t("{value0} gekoppelde gebruikers en uitnodigingen", { value0: current.users_count })}
        />
        <Metric
          label={subscription.billing_cycle === "monthly" ? t("Contractbedrag per maand") : subscription.billing_cycle === "yearly" ? t("Contractbedrag per jaar") : t("Contractbedrag")}
          value={
            subscription.currency
              ? money(subscription.amount_cents, subscription.currency)
              : t("Niet beschikbaar")
          }
          note={<>{netContractAmount && <>{t("Exclusief btw")}. </>}{t("Bedrag uit de abonnementsadministratie; betaalstatus staat bij de factuur.")}</>}
        />
      </div>
      <section className="wi-panel customer-panel-body">
        <h2>{t("Huidige afspraak")}</h2>
        <dl className="customer-summary">
          <div>
            <dt>{t("Proefperiode tot")}</dt>
            <dd>{date(subscription.trial_ends_at)}</dd>
          </div>
          <div>
            <dt>{t("Lopende periode tot")}</dt>
            <dd>{date(subscription.current_period_end)}</dd>
          </div>
          <div>
            <dt>{t("Toegang")}</dt>
            <dd>
              {{
                full_access: t("Volledig"),
                read_only: t("Alleen lezen"),
                suspended: t("Gepauzeerd"),
                blocked: t("Geblokkeerd"),
                billing_only: t("Alleen facturatie"),
              }[current.access_mode || ""] ||
                current.access_mode ||
                t("Niet beschikbaar")}
            </dd>
          </div>
        </dl>
      </section>
      {subscription.provider_subscription_id ? (
        <section className="wi-panel customer-panel-body">
          <h2>{t("Terugkerend abonnement")}</h2>
          <p>{t("Uw bestaande betaalafspraak is gekoppeld aan de betaalprovider. Neem voor een wijziging van plaatsen, prijs of beëindiging contact op met uw platformbeheerder. Zo blijft de wijziging gekoppeld aan deze betaalafspraak.")}</p>
        </section>
      ) : receiptToCheck ? (
        <section className="wi-panel customer-panel-body">
          <h2>{paymentConfirmed ? t("Betaling bevestigd") : t("Betaling controleren")}</h2>
          <Notice error={error} />
          <p role="status">{paymentConfirmed
            ? t("De betaling is bevestigd. De terugkerende betaalafspraak vraagt nog controle; start geen tweede betaling.")
            : existingPayment?.status === 'reconciliation_required'
              ? t("De reactie van de betaalprovider moet worden gecontroleerd. Neem contact op met uw beheerder en start geen tweede betaling.")
              : t("Er staat al een betaalverzoek open. Controleer dat eerst.")}</p>
          <Link className="customer-link" to={languageUrl(`/billing/success?payment_id=${encodeURIComponent(receiptToCheck)}`)}>{t("Controleer dit betaalverzoek")}</Link>
        </section>
      ) : (
        <section className="wi-panel customer-panel-body wi-checkout-activation">
          <div className="wi-checkout-heading">
          <WorkPhoto kind="workshop" />
          <div><h2>{t("Abonnement activeren")}</h2>
          <p>{t("Controleer eerst het bedrag en de periode. Uw toegang verandert pas nadat de betaalprovider de betaling heeft bevestigd.")}</p>
          </div></div>
          <ol className="wi-checkout-steps" aria-label={t("Stappen bij afrekenen")}>
            <li aria-current={!quote && !paymentId ? 'step' : undefined}><span>1</span>{t(" Abonnement & gegevens")}</li>
            <li aria-current={quote && !paymentId ? 'step' : undefined}><span>2</span>{t(" Controleren")}</li>
            <li aria-current={paymentId ? 'step' : undefined}><span>3</span>{t(" Betalen")}</li>
          </ol>
          <State
            loading={plans.isPending}
            error={plans.error}
            onRetry={() => void plans.refetch()}
          >
            {plans.data && (
              <>
                {!plans.data.checkout_configured && (
                  <div className="customer-alert">{t("Online betalen is nog niet volledig geconfigureerd. Uw huidige abonnement blijft zichtbaar.")}</div>
                )}
                <div className="customer-form-grid">
                  <label className="wi-field">{t("Aantal gebruikersplaatsen")}<Input
                      type="number"
                      min={Math.max(current.users_count, 1)}
                      max={1000}
                      step={1}
                      value={seats}
                      disabled={busy || !!paymentId}
                      onChange={(event) => updateSelection(Number(event.target.value), cycle)}
                    />
                  </label>
                  <fieldset className="wi-checkout-period" disabled={busy || !!paymentId}>
                    <legend>{t("Facturatieperiode")}</legend>
                    <div className="wi-checkout-period-options">
                    {(['monthly', 'yearly'] as const).map((period) => <label key={period}>
                      <input type="radio" name="billing-period" value={period} checked={cycle === period} onChange={() => updateSelection(seats, period)} />
                      <strong>{period === 'monthly' ? t("Maandelijks") : t("Jaarlijks")}</strong>
                    </label>)}
                    </div>
                  </fieldset>
                </div>
                <Notice error={error} />
                {paymentId ? (
                  <Link
                    className="customer-link"
                    to={`/billing/success?payment_id=${encodeURIComponent(paymentId)}`}
                  >{t("Controleer dit betaalverzoek")}</Link>
                ) : quote ? (
                  <div className="customer-review">
                    <h3>{t("Controleer uw keuze")}</h3>
                    <dl className="customer-summary">
                      <div>
                        <dt>{t("Abonnement")}</dt>
                        <dd>{quote.plan_name}</dd>
                      </div>
                      <div>
                        <dt>{t("Gebruikersplaatsen")}</dt>
                        <dd>
                          {quote.seats}{t(" ×")}{" "}
                          {money(quote.pricing_basis === "gross" ? quote.unit_gross_cents : quote.unit_amount_cents, quote.currency)}
                          <br />
                          <small>{quote.pricing_basis === "gross" ? t("Inclusief btw") : t("Exclusief btw")}</small>
                        </dd>
                      </div>
                      <div>
                        <dt>{t("Periode")}</dt>
                        <dd>
                          {quote.billing_cycle === "monthly"
                            ? t("Per maand")
                            : t("Per jaar")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("Exclusief btw")}</dt>
                        <dd>{money(quote.subtotal_cents, quote.currency)}</dd>
                      </div>
                      <div>
                        <dt>{t("Btw ")}{quote.vat_percent}%</dt>
                        <dd>{money(quote.vat_cents, quote.currency)}</dd>
                      </div>
                      <div>
                        <dt>{t("Te betalen")}</dt>
                        <dd>
                          <strong>
                            {money(quote.total_cents, quote.currency)}
                          </strong>
                        </dd>
                      </div>
                    </dl>
                    <PaymentMethods amountCents={quote.total_cents} currency={quote.currency} />
                    <LegalDocuments legal={quote.legal} />
                    <label className="customer-checkbox">
                      <input type="checkbox" checked={business} disabled={busy || !canAcceptLegalSet(quote.legal)} onChange={(event) => setBusiness(event.target.checked)} />{' '}
                      <span>{t('Ik bestel voor mijn beroep of bedrijf en ben bevoegd om deze organisatie te vertegenwoordigen.')}</span>
                    </label>
                    <label className="customer-checkbox">
                      <input
                        type="checkbox"
                        checked={terms}
                        disabled={busy || !canAcceptLegalSet(quote.legal)}
                        onChange={(event) => setTerms(event.target.checked)}
                      />{" "}
                      <span>{t('Ik ga akkoord met')}{" "}
                      {legalDocument(quote.legal, 'terms') ? (
                        <a
                          href={legalDocument(quote.legal, 'terms')!.url}
                          target="_blank"
                          rel="noreferrer"
                        >{t("de algemene voorwaarden")}</a>
                      ) : (
                        t('de algemene voorwaarden')
                      )}
                      {legalDocument(quote.legal, 'dpa') && <>{' '}{t('en de')}{' '}
                        <a href={legalDocument(quote.legal, 'dpa')!.url} target="_blank" rel="noopener noreferrer">{t('verwerkersovereenkomst')}</a>
                      </>}
                      {' '}{t('van versie {version}.', { version: quote.legal.version || t('nog niet beschikbaar') })}</span>
                    </label>
                    {getLanguage() !== 'nl' && <p className="list-subtle">{t("De bindende voorwaarden zijn beschikbaar in het Nederlands. Deze taalkeuze vertaalt de voorwaarden niet.")}</p>}
                    <label className="customer-checkbox">
                      <input
                        type="checkbox"
                        checked={recurring}
                        disabled={busy}
                        onChange={(event) => setRecurring(event.target.checked)}
                      /><span>{t("Ik geef toestemming voor een terugkerende betaling van")}{" "}
                      {money(quote.total_cents, quote.currency)}{" "}
                      {quote.billing_cycle === "monthly"
                        ? t("per maand")
                        : t("per jaar")}
                      .</span>
                    </label>
                    <p className="customer-subtle">{t('Het abonnement verlengt per {period}. U kunt de volgende verlenging vóór de verlengdatum stopzetten via', { period: quote.billing_cycle === 'monthly' ? t('maand') : t('jaar') })}{' '}<a href="mailto:info@weldinspectpro.com?subject=WeldInspectPro%20abonnement%20opzeggen">info@weldinspectpro.com</a>. {t('De betaalde periode loopt bij gewone opzegging door.')}</p>
                    <div className="customer-actions">
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={reset}
                      >{t("Keuze aanpassen")}</Button>
                      <Button
                        disabled={
                          busy ||
                          !terms ||
                          !business ||
                          !recurring ||
                          !canAcceptLegalSet(quote.legal) ||
                          !plans.data.checkout_configured
                        }
                        onClick={() => void checkout()}
                      >
                        {busy
                          ? t("Betaalpagina voorbereiden…")
                          : t("Betaal {value0} via Mollie", { value0: money(quote.total_cents, quote.currency) })}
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
                      {busy ? t("Berekenen…") : t("Bedrag controleren")}
                    </Button>
                  </div>
                )}
              </>
            )}
          </State>
        </section>
      )}
      {current.latest_payment?.legal && current.latest_payment.legal_acceptance && <section className="wi-panel customer-panel-body">
        <OrderConfirmationDetails payment={current.latest_payment} />
      </section>}
      <section className="wi-panel customer-panel-body">
        <h2>{t('Voorwaarden en opzegging')}</h2>
        <p>{t('Bekijk de')}{' '}<a href="https://weldinspectpro.com/terms/" target="_blank" rel="noopener noreferrer">{t('gepubliceerde voorwaarden')}</a>{' '}{t('en')}{' '}<a href="https://weldinspectpro.com/privacy/" target="_blank" rel="noopener noreferrer">{t('privacyverklaring')}</a>. {t('Uw eerder vastgelegde afspraak wordt niet automatisch door een nieuw gepubliceerde versie vervangen.')}</p>
        <p>{t('Een volgende verlenging stopzetten of een gegevensoverdracht aanvragen kan via')}{' '}<a href="mailto:info@weldinspectpro.com">info@weldinspectpro.com</a>. {t('Vermeld uw bedrijf en accountadres. Stuur geen wachtwoorden of projectdossiers mee.')}</p>
        <p><a href="https://weldinspectpro.com/cookies/" target="_blank" rel="noopener noreferrer">{t('Cookievoorkeuren beheren')}</a></p>
      </section>
    </>
  );
}
