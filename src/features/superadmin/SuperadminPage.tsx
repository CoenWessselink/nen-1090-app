import { t, useLanguage } from '@/i18n';
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listCustomers } from "@/api/superadminCustomers";
import { getCommercialOverview } from "@/api/superadminCommercialGovernance";
import { PageHeader } from "@/components/layout/PageHeader";
import { Metric, State, date, money } from "./customers/customer-ui";

export function SuperadminPage() {
  useLanguage();
  const customers = useQuery({
    queryKey: ["customers-attention"],
    queryFn: () => listCustomers({ attention: true }),
  });
  const overview = useQuery({
    queryKey: ["commercial-overview"],
    queryFn: getCommercialOverview,
  });
  return (
    <main className="wi-page" data-page="platform-overview">
      <PageHeader
        title={t("Platformoverzicht")}
        description={t("Een korte actielijst, met de klant als vertrekpunt.")}
      >
        <Link to="/superadmin/klanten" className="btn btn-primary">{t("Klanten openen")}</Link>
      </PageHeader>
      <State
        loading={overview.isPending}
        error={overview.error}
        onRetry={() => void overview.refetch()}
      >
        {overview.data && (
          <div className="wi-grid-4">
            <Metric
              label={t("Actieve klanten")}
              value={overview.data.active_tenants}
            />
            <Metric label={t("Proefperiodes")} value={overview.data.trial_tenants} />
            <Metric
              label={t("Betaling controleren")}
              value={overview.data.past_due_tenants}
            />
            <Metric
              label={t("Maandelijks contractvolume")}
              value={money(overview.data.mrr_cents)}
              note={
                overview.data.unavailable_metrics.mrr_cents ||
                t("Actieve lokale afspraken; geen geïncasseerde omzet")
              }
            />
          </div>
        )}
      </State>
      <section className="wi-panel customer-panel-body">
        <div className="customer-panel-heading">
          <h2>{t("Aandacht nodig")}</h2>
          <Link
            to="/superadmin/klanten?attention=true"
            className="customer-link"
          >{t("Alle aandachtspunten")}</Link>
        </div>
        <State
          loading={customers.isPending}
          error={customers.error}
          onRetry={() => void customers.refetch()}
        >
          {customers.data && (
            <>
              <div className="customer-table-wrap">
                <table className="wi-table">
                  <thead>
                    <tr>
                      <th>{t("Klant")}</th>
                      <th>{t("Waarom aandacht nodig?")}</th>
                      <th>{t("Volgende actie")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.data.items.slice(0, 10).flatMap((customer) =>
                      customer.attention.slice(0, 1).map((attention) => (
                        <tr key={`${customer.id}-${attention.key}`}>
                          <td>{customer.name}</td>
                          <td>{attention.label}</td>
                          <td>
                            <Link
                              className="customer-link"
                              to={`/superadmin/tenant/${customer.id}/profile?tab=${attention.tab}`}
                            >{t("Klant openen")}</Link>
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              {customers.data.items.length === 0 && (
                <p>{t("Geen aandachtspunten gevonden.")}</p>
              )}
              <p className="customer-subtle">{t("Bijgewerkt ")}{date(customers.data.generated_at, true)}
              </p>
            </>
          )}
        </State>
      </section>
      <div className="wi-grid-2">
        <section className="wi-panel customer-panel-body">
          <h2>{t("Facturen en betalingen")}</h2>
          <p>{t("Bekijk concepten, uitgifte, verzending en bevestigde betaalinformatie bij de juiste klant.")}</p>
          <Link className="customer-link" to="/superadmin/invoices">{t("Facturatie openen")}</Link>
        </section>
        <section className="wi-panel customer-panel-body">
          <h2>{t("Platformstatus")}</h2>
          <p>{t("Servicestatus, meldingen en activatie staan los van het dagelijkse klantbeheer.")}</p>
          <Link className="customer-link" to="/superadmin/control-center">{t("Platformstatus openen")}</Link>
        </section>
      </div>
    </main>
  );
}
export default SuperadminPage;
