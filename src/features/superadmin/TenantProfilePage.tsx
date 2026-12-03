import { t, useLanguage } from '@/i18n';
import { Fragment, useState } from "react";
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, UserPlus } from "lucide-react";
import { getCustomer } from "@/api/superadminCustomers";
import {
  getGovernanceAuditLog,
  getTenantFeatureFlags,
  getTenantLimits,
  getTenantSubscription,
} from "@/api/superadminCommercialGovernance";
import { Button } from "@/components/ui/Button";
import { CustomerBadge, Metric, Notice, State } from "./customers/customer-ui";
import {
  CustomerUsers,
  AddUserDialog,
  CustomerProfile,
  CustomerProjects,
  CustomerMail,
  CustomerSupport,
} from "./customers/CustomerPanels";
import { TenantSubscriptionPanel } from "./commercial-governance/TenantSubscriptionPanel";
import { TenantLimitsPanel } from "./commercial-governance/TenantLimitsPanel";
import { TenantFeatureFlagsPanel } from "./commercial-governance/TenantFeatureFlagsPanel";
import { GovernanceAuditLog } from "./commercial-governance/GovernanceAuditLog";
import { CustomerInvoices } from "./invoices/InvoiceManagerPage";

const mainTabs = [
  ["overview", "Overzicht"],
  ["users", "Gebruikers"],
  ["subscription", "Abonnement"],
  ["invoices", "Facturen"],
  ["usage", "Gebruik"],
  ["history", "Historie"],
];
const moreTabs = [
  ["company", "Bedrijfsgegevens"],
  ["features", "Functies"],
  ["projects", "Projecten"],
  ["mail", "Mailstatus"],
  ["support", "Ondersteuning"],
];
export default function TenantProfilePage() {
  useLanguage();
  const { tenantId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const cache = useQueryClient();
  const [addingUser, setAddingUser] = useState<string | null>(null);
  const requested = params.get("tab") || "overview";
  const tab = [...mainTabs, ...moreTabs].some(([key]) => key === requested)
    ? requested
    : "overview";
  const dossier = useQuery({
    queryKey: ["customer", tenantId],
    queryFn: () => getCustomer(tenantId),
    enabled: !!tenantId,
  });
  const audit = useQuery({
    queryKey: ["customer-audit", tenantId],
    queryFn: () => getGovernanceAuditLog({ tenant_id: tenantId }),
    enabled: !!tenantId && ["overview", "history"].includes(tab),
  });
  const subscription = useQuery({
    queryKey: ["customer-subscription", tenantId],
    queryFn: () => getTenantSubscription(tenantId),
    enabled: !!tenantId && tab === "subscription",
  });
  const limits = useQuery({
    queryKey: ["customer-limits", tenantId],
    queryFn: () => getTenantLimits(tenantId),
    enabled: !!tenantId && tab === "usage",
  });
  const features = useQuery({
    queryKey: ["customer-features", tenantId],
    queryFn: () => getTenantFeatureFlags(tenantId),
    enabled: !!tenantId && tab === "features",
  });
  async function refresh() {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ["customer", tenantId] }),
      cache.invalidateQueries({ queryKey: ["customers"] }),
      cache.invalidateQueries({ queryKey: ["customers-attention"] }),
      cache.invalidateQueries({ queryKey: ["commercial-overview"] }),
      cache.invalidateQueries({
        queryKey: ["customer-subscription", tenantId],
      }),
      cache.invalidateQueries({ queryKey: ["customer-limits", tenantId] }),
      cache.invalidateQueries({ queryKey: ["customer-features", tenantId] }),
      cache.invalidateQueries({ queryKey: ["customer-audit", tenantId] }),
      cache.invalidateQueries({ queryKey: ["customer-mail", tenantId] }),
    ]);
  }
  const select = (value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set("tab", value);
      return next;
    }, { state: location.state });
  const customer = dossier.data?.customer;
  const back =
    typeof location.state?.customerList === "string"
      ? location.state.customerList
      : "/superadmin/klanten";
  return (
    <main className="wi-page" data-page="customer-dossier">
      <Link to={back} className="customer-link">
        <ArrowLeft size={15} />{t(" Terug naar klanten")}</Link>
      <State
        loading={dossier.isPending}
        error={dossier.data ? null : dossier.error}
        onRetry={() => void dossier.refetch()}
      >
        {customer && dossier.data && (
          <Fragment key={tenantId}>
            <Notice error={dossier.error} />
            {dossier.error && (
              <Button
                variant="secondary"
                disabled={dossier.isFetching}
                onClick={() => void dossier.refetch()}
              >{t("Gegevens opnieuw ophalen")}</Button>
            )}
            <div className="customer-heading">
              <div>
                <h1>{customer.name}</h1>
                <p className="customer-subtle">
                  {customer.id} · {customer.email || t("Geen contactadres")}
                </p>
                <CustomerBadge status={customer.status} />
              </div>
              <Button onClick={() => setAddingUser(tenantId)}>
                <UserPlus size={17} />{t(" Voeg gebruiker toe")}</Button>
            </div>
            <nav className="customer-tabbar" aria-label={t("Klantdossier")}>
              <div className="customer-tabs">
                {mainTabs.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={tab === key ? "active" : ""}
                    aria-current={tab === key ? "page" : undefined}
                    onClick={() => select(key)}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <details className="customer-more">
                <summary>
                  {t(moreTabs.find(([key]) => key === tab)?.[1] || "Meer")}
                </summary>
                <div className="customer-more-menu">
                  {moreTabs.map(([key, label]) => (
                    <Link
                      key={key}
                      to={`?tab=${key}`}
                      state={location.state}
                      className={tab === key ? "active" : ""}
                      onClick={(event) =>
                        event.currentTarget
                          .closest("details")
                          ?.removeAttribute("open")
                      }
                    >
                      {t(label)}
                    </Link>
                  ))}
                </div>
              </details>
            </nav>
            {tab === "overview" && (
              <>
                <div className="wi-grid-3">
                  <Metric
                    label={t("Toegang")}
                    value={<CustomerBadge status={customer.status} />}
                    note={
                      customer.access_mode === "read_only"
                        ? t("Alleen lezen")
                        : customer.access_mode === "full_access"
                          ? t("Toegang actief")
                          : customer.access_mode || t("Niet beschikbaar")
                    }
                  />
                  <Metric
                    label={t("Abonnement")}
                    value={customer.plan_code || t("Niet beschikbaar")}
                    note={t("{value0} actieve gebruikers", { value0: customer.active_users_count })}
                  />
                  <Metric
                    label={t("Contactpersoon")}
                    value={customer.contact_person || "Nog niet ingevuld"}
                    note={customer.email || t("Geen e-mailadres")}
                  />
                </div>
                <section className="wi-panel customer-panel-body">
                  <div className="customer-panel-heading">
                    <h2>{t("Aandacht nodig")}</h2>
                    <Button variant="ghost" onClick={() => select("company")}>{t("Bedrijfsgegevens")}</Button>
                  </div>
                  {customer.attention.length ? (
                    <ul className="customer-action-list">
                      {customer.attention.map((item) => (
                        <li key={item.key}>
                          <span>{item.label}</span>
                          <Button
                            variant="secondary"
                            onClick={() => select(item.tab)}
                          >{t("Bekijken")}</Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{t("Geen openstaande aandachtspunten.")}</p>
                  )}
                </section>
                <State
                  loading={audit.isPending}
                  error={audit.error}
                  onRetry={() => void audit.refetch()}
                >
                  {audit.data && (
                    <GovernanceAuditLog events={audit.data} compact />
                  )}
                </State>
              </>
            )}
            {tab === "users" && (
              <CustomerUsers
                dossier={dossier.data}
                onInvite={() => setAddingUser(tenantId)}
                onRefresh={refresh}
              />
            )}
            {tab === "subscription" && (
              <State
                loading={subscription.isPending}
                error={subscription.error}
                onRetry={() => void subscription.refetch()}
              >
                {subscription.data && (
                  <TenantSubscriptionPanel
                    tenantId={tenantId}
                    tenantName={customer.name}
                    subscription={subscription.data}
                    onRefresh={refresh}
                  />
                )}
              </State>
            )}
            {tab === "usage" && (
              <State
                loading={limits.isPending}
                error={limits.error}
                onRetry={() => void limits.refetch()}
              >
                {limits.data && (
                  <TenantLimitsPanel
                    tenantId={tenantId}
                    tenantName={customer.name}
                    limits={limits.data}
                    onRefresh={refresh}
                  />
                )}
              </State>
            )}
            {tab === "features" && (
              <State
                loading={features.isPending}
                error={features.error}
                onRetry={() => void features.refetch()}
              >
                {features.data && (
                  <TenantFeatureFlagsPanel
                    tenantId={tenantId}
                    tenantName={customer.name}
                    features={features.data}
                    onRefresh={refresh}
                  />
                )}
              </State>
            )}
            {tab === "history" && (
              <State
                loading={audit.isPending}
                error={audit.error}
                onRetry={() => void audit.refetch()}
              >
                {audit.data && <GovernanceAuditLog events={audit.data} />}
              </State>
            )}
            {tab === "company" && (
              <CustomerProfile
                key={tenantId}
                dossier={dossier.data}
                onRefresh={refresh}
              />
            )}
            {tab === "projects" && <CustomerProjects customer={customer} />}
            {tab === "mail" && <CustomerMail customer={customer} />}
            {tab === "support" && (
              <CustomerSupport customer={customer} onRefresh={refresh} />
            )}
            {tab === "invoices" && (
              <CustomerInvoices
                tenantId={tenantId}
                tenantName={customer.name}
              />
            )}
            {addingUser === tenantId && (
              <AddUserDialog
                key={tenantId}
                dossier={dossier.data}
                onClose={() => setAddingUser(null)}
                onRefresh={refresh}
              />
            )}
          </Fragment>
        )}
      </State>
    </main>
  );
}
