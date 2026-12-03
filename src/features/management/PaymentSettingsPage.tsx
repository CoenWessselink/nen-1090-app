import { t, useLanguage } from '@/i18n';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Info, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getPlatformBillingSettings, type PlatformBillingSettings } from '@/api/platformBillingSettings';
import { useSession } from '@/app/session/SessionContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { State, money } from '@/features/superadmin/customers/customer-ui';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { LegalDocuments } from '@/features/billing/LegalDocuments';
import BillingNoticesPanel from './BillingNoticesPanel';

const sellerFields = [
  ['name', 'Bedrijfsnaam verkoper'], ['email', 'Contactadres verkoper'],
  ['address', 'Adres'], ['kvk', 'Registratienummer'],
  ['vat_number', 'Btw-nummer'], ['iban', 'Rekeningnummer'],
] as const;

export default function PaymentSettingsPage() {
  useLanguage();
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  if (!session.hasPermission('tenants.read') || session.isImpersonating || supporting) {
    return <section className="wi-panel" role="alert">
      <h1>{t("Betaalinstellingen niet beschikbaar")}</h1>
      <p>{supporting ? t("Stop de meekijksessie om de betaalinstellingen van het platform te bekijken.") : t("Deze instellingen zijn alleen beschikbaar voor de platformbeheerder.")}</p>
      <Link className="btn btn-secondary" to="/dashboard">{t("Naar werkomgeving")}</Link>
    </section>;
  }
  return <PaymentSettingsContent key={session.user?.email} />;
}

function PaymentSettingsContent() {
  useLanguage();
  const session = useSession();
  const settings = useQuery({
    queryKey: ['platform-billing-settings', session.user?.email],
    queryFn: getPlatformBillingSettings,
    staleTime: 30_000,
  });
  return (
    <div className="wi-page" data-page="payment-settings">
      <PageHeader title={t("Betaalinstellingen")} description={t("Verkopersgegevens, tarieven en de betaalomgeving van WeldInspectPro.")}>
        <Button variant="secondary" disabled={settings.isFetching} onClick={() => void settings.refetch()}>
          <RefreshCw size={16} aria-hidden="true" /> {settings.isFetching ? t("Controleren…") : t("Opnieuw controleren")}
        </Button>
      </PageHeader>
      <State loading={settings.isPending} error={settings.error} onRetry={() => void settings.refetch()}>
        {settings.data && <PaymentConfiguration settings={settings.data} />}
      </State>
      <BillingNoticesPanel />
    </div>
  );
}

function PaymentConfiguration({ settings }: { settings: PlatformBillingSettings }) {
  useLanguage();
  const { provider } = settings;
  const title = provider.recovery_mode ? t("Betalen is tijdelijk geblokkeerd") : !settings.checkout_configured ? t("Betaalomgeving nog niet compleet") : provider.mode === 'test' ? t("Mollie-testomgeving ingesteld") : t("Mollie-liveomgeving ingesteld");
  return <>
    <section className={`management-notice${!settings.checkout_configured || provider.recovery_mode ? ' is-warning' : ''}`} aria-label={t("Betaalomgeving")}>
      <ShieldCheck size={22} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{provider.recovery_mode ? t("Nieuwe betalingen zijn uitgeschakeld zolang de herstelomgeving actief is.") : settings.checkout_configured ? t("De benodigde betaalinstellingen zijn aanwezig. Bekijk hieronder de actuele gegevens.") : t("Vul de ontbrekende betaal- en verkopersgegevens aan voordat klanten kunnen afrekenen.")}</p>
      </div>
    </section>
    {settings.issues.length > 0 && <section className="wi-panel management-section" aria-labelledby="payment-attention-title">
      <h2 id="payment-attention-title">{t("Nog te regelen")}</h2>
      <ul className="customer-action-list">{settings.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}</li>)}</ul>
    </section>}
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>{t("Verkoper en factuurgegevens")}</h2><p>{t("De vastgelegde gegevens voor online betalen en facturen.")}</p></div>
      <div className="customer-form-grid">
        {sellerFields.map(([key, label]) => <label key={key}>{t(label)}<input className="input" value={settings.seller[key] || ''} placeholder={t("Nog niet ingesteld")} readOnly /></label>)}
        <label>{t("Versie verkoopvoorwaarden")}<input className="input" value={settings.terms.version || ''} placeholder={t("Niet vastgelegd")} readOnly /></label>
        <label>{t("Verkoopvoorwaarden")}<input className="input" value={settings.terms.url || ''} placeholder={t("Nog niet ingesteld")} readOnly /></label>
      </div>
      {settings.terms.url?.startsWith('https://') && <p><a href={settings.terms.url} target="_blank" rel="noopener noreferrer" className="customer-link">{t("Verkoopvoorwaarden bekijken ")}<ExternalLink size={14} aria-hidden="true" /></a></p>}
      {settings.legal && <LegalDocuments legal={settings.legal} />}
      <div className="management-section">
        <h2>{t("Abonnementen")}</h2>
        <p className="customer-subtle">{t("Publieke tarieven per gebruiker. Inclusief en exclusief btw staan afzonderlijk vermeld.")}</p>
        <div className="management-plan-grid">{settings.public_plans.map((plan) => <article className="management-plan" key={plan.billing_cycle}>
          <h3>{plan.billing_cycle === 'monthly' ? t("Maandabonnement") : t("Jaarabonnement")}</h3>
          <div className="management-plan-price">{money(plan.total_cents)}</div>
          <p>{t("inclusief btw per gebruiker per ")}{plan.billing_cycle === 'monthly' ? t("maand") : t("jaar")}</p>
          <dl className="management-status-list">
            <div><dt>{t("Exclusief btw")}</dt><dd>{money(plan.subtotal_cents)}</dd></div>
            <div><dt>{t("Btw (")}{plan.vat_percent}%)</dt><dd>{money(plan.vat_cents)}</dd></div>
          </dl>
        </article>)}</div>
        {!settings.public_plans.length && <p>{t("De publieke tarieven konden niet worden vastgesteld. Controleer de melding hierboven.")}</p>}
      </div>
    </section>
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>{t("Mollie en betaalstatus")}</h2><p>{t("Configuratie, betalingen en incassomachtigingen hebben elk een eigen status.")}</p></div>
      <dl className="management-status-list">
        <div><dt>{t("Betaalprovider")}</dt><dd>{t("Mollie")}</dd></div>
        <div><dt>{t("Omgeving")}</dt><dd>{provider.mode === 'live' ? t("Live") : provider.mode === 'test' ? t("Test") : t("Niet ingesteld")}</dd></div>
        <div><dt>{t("Betaalconfiguratie")}</dt><dd>{settings.checkout_configured ? t("Compleet") : t("Nog niet compleet")}</dd></div>
        <div><dt>{t("Geslaagde betaling")}</dt><dd>{t("Bekijk de bevestigde betaalstatus bij de klant.")}</dd></div>
        <div><dt>{t("Terugkerende betaling")}</dt><dd>{settings.recurring.implementation_available ? t('Na een bevestigde betaling, geldige machtiging en tijdige aankondiging.') : t("Nog niet beschikbaar")}</dd></div>
        <div><dt>{t('Bestelbevestigingen')}</dt><dd>{settings.confirmation?.configured ? t('Verzenddienst ingesteld; bekijk de afzonderlijke verzendstatus hieronder.') : t('Verzendinstellingen nog te controleren.')}</dd></div>
        <div><dt>{t('Aankondiging vervolgbetaling')}</dt><dd>{t('Minimaal veertien kalenderdagen vóór de eerste vervolgbetaling.')}</dd></div>
      </dl>
      <p className="customer-subtle"><Info size={15} aria-hidden="true" />{t(" Deze pagina leest de opgeslagen instellingen. Een werkende livebetaling of incasso wordt hier niet automatisch als getest aangemerkt.")}</p>
      <div className="management-settings-actions">
        <a className="btn btn-primary" href={provider.dashboard_url} target="_blank" rel="noopener noreferrer">{t("Mollie openen ")}<ExternalLink size={16} aria-hidden="true" /></a>
        <Link className="btn btn-secondary" to="/superadmin/invoices">{t("Betaalbeheer")}</Link>
      </div>
    </section>
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>{t("Bestaande klantafspraken")}</h2><p>{t("Afgesproken klanttarieven worden in het betreffende klantdossier beheerd.")}</p></div>
      <dl className="management-status-list">{settings.tenant_prices.map((price) => <div key={price.billing_cycle}><dt>{price.billing_cycle === 'monthly' ? t("Standaard maandtarief") : t("Standaard jaartarief")}</dt><dd>{price.unit_amount_cents == null ? t("Geen algemeen tarief ingesteld") : t("{value0} exclusief btw per gebruiker", { value0: money(price.unit_amount_cents) })}</dd></div>)}</dl>
      <div className="management-settings-actions"><Link className="btn btn-secondary" to="/superadmin/klanten">{t("Klantafspraken bekijken")}</Link></div>
    </section>
  </>;
}
