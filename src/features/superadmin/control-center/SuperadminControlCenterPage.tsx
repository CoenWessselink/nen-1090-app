import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  getSuperadminHealth,
  getSuperadminErrors,
  getSuperadminOnboarding,
} from "@/api/superadminControlCenter";
import { getGovernanceAuditLog } from "@/api/superadminCommercialGovernance";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { State, Metric, date } from "../customers/customer-ui";
import { GovernanceAuditLog } from "../commercial-governance/GovernanceAuditLog";

const tabs = [
  ["health", "Gezondheid"],
  ["errors", "Meldingen"],
  ["onboarding", "Activatie"],
  ["audit", "Historie"],
];
export function SuperadminControlCenterPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.some(([key]) => key === params.get("tab"))
    ? params.get("tab")!
    : "health";
  const [search, setSearch] = useState("");
  const [unresolved, setUnresolved] = useState(true);
  const health = useQuery({
    queryKey: ["platform-health"],
    queryFn: getSuperadminHealth,
    enabled: tab === "health",
  });
  const errors = useQuery({
    queryKey: ["platform-errors"],
    queryFn: getSuperadminErrors,
    enabled: tab === "errors",
  });
  const onboarding = useQuery({
    queryKey: ["platform-onboarding"],
    queryFn: getSuperadminOnboarding,
    enabled: tab === "onboarding",
  });
  const audit = useQuery({
    queryKey: ["platform-audit"],
    queryFn: () => getGovernanceAuditLog({ limit: 100 }),
    enabled: tab === "audit",
  });
  const current =
    tab === "health"
      ? health
      : tab === "errors"
        ? errors
        : tab === "onboarding"
          ? onboarding
          : audit;
  const records = errors.data?.filter(
    (item) =>
      (!unresolved || !item.resolved) &&
      `${item.tenant_name} ${item.path} ${item.message}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const statusLabel = (state: string) =>
    ({
      healthy: "Gezond gemeten",
      reachable: "Bereikbaar",
      authenticated: "Sessie gecontroleerd",
      configured: "Geconfigureerd",
      not_configured: "Niet geconfigureerd",
      unknown: "Niet vastgesteld",
      down: "Niet bereikbaar",
      degraded: "Controle vereist",
    })[state] || state;
  return (
    <main className="wi-page" data-page="platform-status">
      <PageHeader
        title="Platformstatus"
        description="Technisch beheer staat apart van het dagelijkse klantwerk."
      >
        <Button
          variant="secondary"
          disabled={current.isFetching}
          onClick={() => void current.refetch()}
        >
          Opnieuw controleren
        </Button>
      </PageHeader>
      <nav className="customer-tabs" aria-label="Platformstatus">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? "active" : ""}
            onClick={() => setParams({ tab: key })}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "health" && (
        <State
          loading={health.isPending}
          error={health.error}
          onRetry={() => void health.refetch()}
        >
          {health.data && (
            <>
              <section className="wi-panel customer-panel-body">
                <h2>Beschikbaarheid</h2>
                <p className="customer-subtle">
                  Gecontroleerd {date(health.data.api.current_time, true)}.
                  Configuratie en bewezen werking zijn afzonderlijke controles.
                </p>
                <div className="customer-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>Onderdeel</th>
                        <th>Status</th>
                        <th>Betekenis</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        [
                          "API",
                          health.data.api.status,
                          "Deze API-aanvraag heeft een antwoord ontvangen.",
                        ],
                        [
                          "Database",
                          health.data.database.status,
                          health.data.database.latency_ms == null
                            ? "Geen succesvolle meetwaarde."
                            : `Leescontrole in ${health.data.database.latency_ms} ms.`,
                        ],
                        [
                          "Aanmelding",
                          health.data.auth.status,
                          "De huidige beheersessie is gecontroleerd.",
                        ],
                        [
                          "Maildienst",
                          health.data.mail.status,
                          `Provider: ${health.data.mail.provider}. Verzending wordt per bericht bevestigd.`,
                        ],
                        [
                          "Opslag",
                          health.data.storage.status,
                          "Een uploadtest is een afzonderlijke controle.",
                        ],
                      ].map(([label, state, meaning]) => (
                        <tr key={label}>
                          <td>{label}</td>
                          <td>
                            <Badge
                              tone={
                                [
                                  "healthy",
                                  "reachable",
                                  "authenticated",
                                ].includes(state)
                                  ? "success"
                                  : state === "down"
                                    ? "danger"
                                    : "neutral"
                              }
                            >
                              {statusLabel(state)}
                            </Badge>
                          </td>
                          <td>{meaning}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <div className="wi-grid-4">
                <Metric label="Klanten" value={health.data.counts.tenants} />
                <Metric label="Gebruikers" value={health.data.counts.users} />
                <Metric label="Projecten" value={health.data.counts.projects} />
                <Metric
                  label="Meldingen afgelopen 24 uur"
                  value={health.data.recent.errors_24h}
                />
              </div>
              {health.data.unavailable_metrics && (
                <details className="wi-panel customer-panel-body">
                  <summary>Niet beschikbare metingen</summary>
                  <ul>
                    {Object.entries(health.data.unavailable_metrics).map(
                      ([key, reason]) => (
                        <li key={key}>{reason}</li>
                      ),
                    )}
                  </ul>
                </details>
              )}
            </>
          )}
        </State>
      )}
      {tab === "errors" && (
        <>
          <div className="customer-toolbar">
            <label className="wi-field">
              Zoeken
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Klant, onderdeel of melding"
              />
            </label>
            <label className="customer-checkbox">
              <input
                type="checkbox"
                checked={unresolved}
                onChange={(event) => setUnresolved(event.target.checked)}
              />{" "}
              Alleen onopgelost
            </label>
          </div>
          <State
            loading={errors.isPending}
            error={errors.error}
            onRetry={() => void errors.refetch()}
          >
            {records && (
              <section className="wi-panel customer-panel-body">
                <div className="customer-table-wrap">
                  <table className="wi-table">
                    <thead>
                      <tr>
                        <th>Tijd</th>
                        <th>Klant</th>
                        <th>Melding</th>
                        <th>Onderdeel</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((item) => (
                        <tr key={item.id}>
                          <td>{date(item.created_at, true)}</td>
                          <td>
                            {item.tenant_id ? (
                              <Link
                                to={`/superadmin/tenant/${item.tenant_id}/profile`}
                              >
                                {item.tenant_name || item.tenant_id.slice(0, 8)}
                              </Link>
                            ) : (
                              "Niet gekoppeld"
                            )}
                          </td>
                          <td>
                            {item.message || "Geen fouttekst geregistreerd"}
                          </td>
                          <td>
                            {item.method} {item.path}
                          </td>
                          <td>
                            {item.status_code || "Niet vastgelegd"} ·{" "}
                            {item.resolved ? "Opgelost" : "Open"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {records.length === 0 && (
                  <p>Geen meldingen gevonden in de geladen selectie.</p>
                )}
                <p className="customer-subtle">
                  De meest recente 100 geregistreerde meldingen.
                </p>
              </section>
            )}
          </State>
        </>
      )}
      {tab === "onboarding" && (
        <State
          loading={onboarding.isPending}
          error={onboarding.error}
          onRetry={() => void onboarding.refetch()}
        >
          {onboarding.data && (
            <section className="wi-panel customer-panel-body">
              <h2>Accountactivatie</h2>
              <div className="customer-table-wrap">
                <table className="wi-table">
                  <thead>
                    <tr>
                      <th>Klant</th>
                      <th>Gebruiker</th>
                      <th>Aangemaakt</th>
                      <th>Account</th>
                      <th>Actie</th>
                    </tr>
                  </thead>
                  <tbody>
                    {onboarding.data.map((item) => (
                      <tr key={`${item.tenant_id}-${item.user_id}`}>
                        <td>{item.tenant_name}</td>
                        <td>
                          <strong>{item.name || item.email}</strong>
                          <p>{item.email}</p>
                        </td>
                        <td>{date(item.created_at)}</td>
                        <td>
                          <Badge
                            tone={
                              item.status === "activated"
                                ? "success"
                                : "warning"
                            }
                          >
                            {item.status === "activated"
                              ? "Actief"
                              : item.status === "pending_activation"
                                ? "Wacht op activatie"
                                : item.status}
                          </Badge>
                        </td>
                        <td>
                          <Link
                            className="customer-link"
                            to={`/superadmin/tenant/${item.tenant_id}/profile?tab=users`}
                          >
                            Activatie beheren
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {onboarding.data.length === 0 && (
                <p>Geen activatiegegevens gevonden.</p>
              )}
              <p className="customer-subtle">
                Uitnodiging versturen, link maken en handmatige activatie
                gebeuren in het klantdossier, met de juiste klantcontext en
                reden.
              </p>
            </section>
          )}
        </State>
      )}
      {tab === "audit" && (
        <State
          loading={audit.isPending}
          error={audit.error}
          onRetry={() => void audit.refetch()}
        >
          {audit.data && <GovernanceAuditLog events={audit.data} />}
        </State>
      )}
    </main>
  );
}
export default SuperadminControlCenterPage;
