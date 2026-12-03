import { t, useLanguage } from '@/i18n';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getTenantBillingStatus } from '@/api/billing';
import { getCompanySettings } from '@/api/settings';
import { useSession } from '@/app/session/SessionContext';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CompanySettingsCard } from '@/features/instellingen/components/CompanySettingsCard';
import { HelpPage } from '@/features/help/HelpPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import {
  CustomerBadge,
  Metric,
  State,
  date,
} from '@/features/superadmin/customers/customer-ui';
import {
  companyMemberStatusLabel,
  companyRoleLabel,
  getCompanyMembers,
} from './companyManagementApi';

function ManagementHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="customer-page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </header>
  );
}

function PermissionMessage() {
  useLanguage();
  return (
    <div className="wi-page" data-page="company-management-permission">
      <ManagementHeading title={t("Bedrijfsbeheer")} description={t("Gegevens en toegang van je bedrijfsomgeving.")} />
      <ErrorState
        title={t("Deze pagina is voor de bedrijfsbeheerder")}
        description={t("Je huidige rol geeft geen toegang tot dit onderdeel. Neem contact op met de beheerder van je organisatie.")}
      />
      <Link className="btn btn-secondary" to="/beheer">{t("Terug naar overzicht")}</Link>
    </div>
  );
}

function CompanyOverview() {
  useLanguage();
  const session = useSession();
  const tenantId = String(session.user?.tenantId || '');
  const email = session.user?.email || '';
  const canReadCompany = session.hasPermission('settings.read');
  const canReadBilling = session.hasPermission('billing.read');
  const canManageCompany = session.hasPermission('settings.write');
  const company = useQuery({
    queryKey: ['management-company', tenantId, email],
    queryFn: async () => {
      const result = await getCompanySettings();
      if (String(result.tenant_id || '') !== tenantId) {
        throw new Error(t("De bedrijfsomgeving is gewijzigd. Open het beheer opnieuw."));
      }
      return result;
    },
    enabled: Boolean(tenantId) && canReadCompany,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const billing = useQuery({
    queryKey: ['management-billing', tenantId, email],
    queryFn: async () => {
      const result = await getTenantBillingStatus();
      if (result.tenant_id !== tenantId) {
        throw new Error(t("De abonnementsgegevens horen bij een andere bedrijfsomgeving. Open het beheer opnieuw."));
      }
      return result;
    },
    enabled: Boolean(tenantId) && canReadBilling,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const value = (key: string) => {
    const raw = company.data?.[key];
    return typeof raw === 'string' && raw.trim() ? raw : t("Nog niet ingevuld");
  };
  const current = billing.isError ? undefined : billing.data;
  const name = !company.isError && typeof company.data?.company_name === 'string' && company.data.company_name.trim()
    ? company.data.company_name
    : session.user?.tenantDisplayName || session.user?.tenant || t("Je organisatie");
  const accessLabel = current?.access_mode
    ? ({ full_access: t("Volledige toegang"), read_only: t("Alleen lezen"), blocked: t("Geblokkeerd") } as Record<string, string>)[current.access_mode] || current.access_mode
    : t("Niet beschikbaar");

  return (
    <div className="wi-page" data-page="company-management-overview">
      <ManagementHeading title={t("Overzicht")} description={t("Bedrijfsbeheer voor {value0}. Je gegevens, gebruikers en abonnement op één plek.", { value0: name })} />
      <div className="wi-actions">
        <Link className="btn btn-primary" to="/projecten">{t("Naar projecten")}</Link>
        {canReadBilling && <Link className="btn btn-secondary" to="/billing">{t("Abonnement bekijken")}</Link>}
      </div>

      {canReadBilling && (
        <State loading={billing.isPending} error={billing.error} onRetry={() => void billing.refetch()}>
          {current && (
            <div className="customer-form-grid management-overview-stats">
              <Metric label={t("Bedrijfsstatus")} value={<CustomerBadge status={current.tenant_status} />} note={accessLabel} />
              <Metric label={t("Abonnement")} value={current.subscription.plan_name || current.subscription.plan_code || 'Nog niet vastgelegd'} note={<CustomerBadge status={current.subscription.status} />} />
              <Metric label={t("Gebruikers")} value={current.users_count} note={current.subscription.seats == null ? t("Aantal gebruikersplaatsen niet beschikbaar") : t("{value0} gebruikersplaatsen in het abonnement", { value0: current.subscription.seats })} />
              <Metric label={t("Jouw rol")} value={companyRoleLabel(session.user?.role)} note={email} />
            </div>
          )}
        </State>
      )}

      <div className="customer-form-grid">
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>{t("Bedrijfsgegevens")}</h2></div>
          {canReadCompany ? (
            <State loading={company.isPending} error={company.error} onRetry={() => void company.refetch()}>
              {company.data && (
                <>
                  <dl className="customer-summary">
                    <div><dt>{t("Bedrijf")}</dt><dd>{value('company_name')}</dd></div>
                    <div><dt>{t("Contactpersoon")}</dt><dd>{value('contact_person')}</dd></div>
                    <div><dt>{t("E-mailadres")}</dt><dd>{value('email')}</dd></div>
                    <div><dt>{t("Adres")}</dt><dd>{value('address_line_1')}<br />{[company.data.postal_code, company.data.city].filter((part) => typeof part === 'string' && part.trim()).join(' ')}</dd></div>
                  </dl>
                  <Link className="customer-link" to="/beheer?tab=bedrijfsgegevens">{canManageCompany ? t("Bedrijfsgegevens aanpassen") : t("Bedrijfsgegevens bekijken")}</Link>
                </>
              )}
            </State>
          ) : (
            <>
              <dl className="customer-summary">
                <div><dt>{t("Bedrijf")}</dt><dd>{name}</dd></div>
                <div><dt>{t("Jouw rol")}</dt><dd>{companyRoleLabel(session.user?.role)}</dd></div>
                <div><dt>{t("Jouw account")}</dt><dd>{email}</dd></div>
              </dl>
              <p className="customer-subtle">{t("De bedrijfsbeheerder beheert de organisatiegegevens en het abonnement.")}</p>
            </>
          )}
        </section>
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>{t("Snel naar")}</h2></div>
          <div className="management-quick-links">
            {canManageCompany && <Link className="management-quick-link" to="/beheer?tab=gebruikers"><strong>{t("Gebruikers")}</strong><span>{t("Bekijk de accounts, rollen en status binnen je bedrijf.")}</span></Link>}
            {canReadBilling && <Link className="management-quick-link" to="/billing"><strong>{t("Abonnement en facturen")}</strong><span>{t("Bekijk je pakket, betaalafspraken en facturen.")}</span></Link>}
            {canReadCompany && <Link className="management-quick-link" to="/beheer?tab=bedrijfsgegevens"><strong>{t("Bedrijfsgegevens")}</strong><span>{t("Contactgegevens, factuuradres en het logo op je rapporten.")}</span></Link>}
            <Link className="management-quick-link" to="/beheer?tab=support"><strong>{t("Support")}</strong><span>{t("Hulp bij projecten, inspecties en toegang.")}</span></Link>
          </div>
        </section>
      </div>

      {current && (
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>{t("Abonnementsperiode")}</h2><Link className="customer-link" to="/billing">{t("Details bekijken")}</Link></div>
          <dl className="customer-summary">
            <div><dt>{t("Facturatie")}</dt><dd>{current.subscription.billing_cycle === 'monthly' ? t("Maandelijks") : current.subscription.billing_cycle === 'yearly' ? t("Jaarlijks") : t("Niet vastgelegd")}</dd></div>
            <div><dt>{t("Huidige periode tot")}</dt><dd>{date(current.subscription.current_period_end)}</dd></div>
            {current.subscription.trial_ends_at && <div><dt>{t("Proefperiode tot")}</dt><dd>{date(current.subscription.trial_ends_at)}</dd></div>}
          </dl>
        </section>
      )}
    </div>
  );
}

function CompanyUsers() {
  useLanguage();
  const session = useSession();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const tenantId = String(session.user?.tenantId || '');
  const members = useQuery({
    queryKey: ['management-team', tenantId, session.user?.email],
    queryFn: getCompanyMembers,
    enabled: Boolean(tenantId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const rows = members.data || [];
  const searchTerm = search.trim().toLocaleLowerCase('nl-NL');
  const filtered = rows.filter((member) =>
    (!searchTerm || `${member.name || ''} ${member.email}`.toLocaleLowerCase('nl-NL').includes(searchTerm)) &&
    (!role || member.role === role) &&
    (!status || member.status === status),
  );

  return (
    <div className="wi-page" data-page="company-management-users">
      <ManagementHeading title={t("Gebruikers")} description={t("Accounts en rollen van {value0}.", { value0: session.user?.tenantDisplayName || session.user?.tenant || t("je organisatie") })} />
      <State loading={members.isPending} error={members.error} onRetry={() => void members.refetch()}>
        {members.data && (
          <section className="wi-panel customer-panel-body">
            <div className="customer-panel-heading">
              <div><h2>{t("Gebruikers van je bedrijf")}</h2><p className="customer-subtle">{rows.length}{t(" accounts · ")}{rows.filter((member) => member.status === 'active').length}{t(" actief")}</p></div>
              <Button variant="secondary" disabled={members.isFetching} onClick={() => void members.refetch()}>{members.isFetching ? t("Vernieuwen…") : t("Vernieuwen")}</Button>
            </div>
            <div className="customer-toolbar">
              <label className="wi-field">{t("Zoek naam of e-mailadres")}<Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <label className="wi-field">{t("Rol")}<select value={role} onChange={(event) => setRole(event.target.value)}><option value="">{t("Alle rollen")}</option>{[...new Set(rows.map((member) => member.role))].sort().map((value) => <option key={value} value={value}>{companyRoleLabel(value)}</option>)}</select></label>
              <label className="wi-field">{t("Status")}<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">{t("Alle statussen")}</option>{[...new Set(rows.map((member) => member.status))].sort().map((value) => <option key={value} value={value}>{companyMemberStatusLabel(value)}</option>)}</select></label>
            </div>
            <p className="customer-subtle" role="status">{filtered.length}{t(" van ")}{rows.length}{t(" accounts zichtbaar")}</p>
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead><tr><th>{t("Medewerker")}</th><th>{t("Rol")}</th><th>{t("Status")}</th><th>{t("Toegevoegd")}</th></tr></thead>
                <tbody>
                  {filtered.map((member) => (
                    <tr key={member.tenant_user_id}>
                      <td><div className="customer-name"><strong>{member.name || member.email}{member.email.toLowerCase() === session.user?.email.toLowerCase() ? t(" (jij)") : ''}</strong><small>{member.email}</small></div></td>
                      <td>{companyRoleLabel(member.role)}</td>
                      <td><Badge tone={member.status === 'active' ? 'success' : 'neutral'}>{companyMemberStatusLabel(member.status)}</Badge></td>
                      <td>{date(member.created_at)}</td>
                    </tr>
                  ))}
                  {!filtered.length && <tr><td colSpan={4} className="customer-list-empty">{rows.length ? t("Geen gebruikers gevonden. Pas je zoekopdracht of filters aan.") : t("Er zijn geen gebruikers door de server teruggegeven.")}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </State>
      <section className="wi-panel customer-panel-body">
        <h2>{t("Toegang wijzigen")}</h2>
        <p>{t("Neem voor een nieuw account of een wijziging in de toegang contact op met de platformbeheerder.")}</p>
        <Link className="customer-link" to="/beheer?tab=support">{t("Ondersteuning bij gebruikers en toegang")}</Link>
      </section>
    </div>
  );
}

export default function CompanyManagementPage() {
  useLanguage();
  const [parameters] = useSearchParams();
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  const tab = parameters.get('tab') || 'overzicht';
  if (tab === 'support') return <HelpPage />;
  if (supporting) {
    return (
      <div className="wi-page" data-page="company-management-support-scope">
        <ManagementHeading title={t("Meekijken in de werkomgeving")} description={t("De tijdelijke supportsessie geeft alleen leestoegang tot het werkoverzicht, projecten en inspecties.")} />
        <section className="wi-panel customer-panel-body">
          <h2>{t("Bedrijfsbeheer buiten de supportsessie")}</h2>
          <p>{t("Beëindig de supportsessie via de balk hierboven om terug te keren naar het klantdossier.")}</p>
          <Link className="btn btn-primary" to="/dashboard">{t("Naar werkomgeving")}</Link>
        </section>
      </div>
    );
  }
  if (!session.user?.tenantId) {
    return (
      <div className="wi-page" data-page="company-management-missing-context">
        <ManagementHeading title={t("Bedrijfsbeheer")} description={t("Gegevens en toegang van je bedrijfsomgeving.")} />
        <ErrorState title={t("Bedrijfsomgeving niet beschikbaar")} description={t("Je account heeft momenteel geen bevestigde bedrijfsomgeving. Meld je opnieuw aan om je toegang te controleren.")} />
        <Link className="btn btn-primary" to="/logout">{t("Opnieuw aanmelden")}</Link>
      </div>
    );
  }
  if (tab === 'bedrijfsgegevens' || tab === 'instellingen') {
    if (!session.hasPermission('settings.read')) return <PermissionMessage />;
    return (
      <div className="wi-page" data-page="company-management-settings">
        <ManagementHeading title={t("Bedrijfsgegevens")} description={t("Houd de contact- en factuurgegevens en het logo van je bedrijf actueel.")} />
        <CompanySettingsCard key={String(session.user?.tenantId || '')} />
      </div>
    );
  }
  if (tab === 'gebruikers') {
    if (!session.hasPermission('settings.write')) return <PermissionMessage />;
    return <CompanyUsers key={String(session.user?.tenantId || '')} />;
  }
  return <CompanyOverview />;
}
