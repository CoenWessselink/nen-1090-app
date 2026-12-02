import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listCustomers } from "@/api/superadminCustomers";
import { getCommercialOverview } from "@/api/superadminCommercialGovernance";
import { PageHeader } from "@/components/layout/PageHeader";
import { Metric, State, date, money } from "./customers/customer-ui";

export function SuperadminPage() {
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
        title="Platformoverzicht"
        description="Een korte actielijst, met de klant als vertrekpunt."
      >
        <Link to="/superadmin/klanten" className="btn btn-primary">
          Klanten openen
        </Link>
      </PageHeader>
      <State
        loading={overview.isPending}
        error={overview.error}
        onRetry={() => void overview.refetch()}
      >
        {overview.data && (
          <div className="wi-grid-4">
            <Metric
              label="Actieve klanten"
              value={overview.data.active_tenants}
            />
            <Metric label="Proefperiodes" value={overview.data.trial_tenants} />
            <Metric
              label="Betaling controleren"
              value={overview.data.past_due_tenants}
            />
            <Metric
              label="Maandelijks contractvolume"
              value={money(overview.data.mrr_cents)}
              note={
                overview.data.unavailable_metrics.mrr_cents ||
                "Actieve lokale afspraken; geen geïncasseerde omzet"
              }
            />
          </div>
        )}
      </State>
      <section className="wi-panel customer-panel-body">
        <div className="customer-panel-heading">
          <h2>Aandacht nodig</h2>
          <Link
            to="/superadmin/klanten?attention=true"
            className="customer-link"
          >
            Alle aandachtspunten
          </Link>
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
                      <th>Klant</th>
                      <th>Waarom aandacht nodig?</th>
                      <th>Volgende actie</th>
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
                            >
                              Klant openen
                            </Link>
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              {customers.data.items.length === 0 && (
                <p>Geen aandachtspunten gevonden.</p>
              )}
              <p className="customer-subtle">
                Bijgewerkt {date(customers.data.generated_at, true)}
              </p>
            </>
          )}
        </State>
      </section>
      <div className="wi-grid-2">
        <section className="wi-panel customer-panel-body">
          <h2>Facturen en betalingen</h2>
          <p>
            Bekijk concepten, uitgifte, verzending en bevestigde
            betaalinformatie bij de juiste klant.
          </p>
          <Link className="customer-link" to="/superadmin/invoices">
            Facturatie openen
          </Link>
        </section>
        <section className="wi-panel customer-panel-body">
          <h2>Platformstatus</h2>
          <p>
            Servicestatus, meldingen en activatie staan los van het dagelijkse
            klantbeheer.
          </p>
          <Link className="customer-link" to="/superadmin/control-center">
            Platformstatus openen
          </Link>
        </section>
      </div>
    </main>
  );
}
export default SuperadminPage;
