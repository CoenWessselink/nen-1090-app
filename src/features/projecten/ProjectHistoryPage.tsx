import { t, useLanguage } from '@/i18n';
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { getProject } from "@/api/projects";
import { getProjectHistory } from "@/api/workflow";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "@/features/mobile/MobilePageScaffold";
import {
  dateTime,
  ProjectTabs,
  ResourceState,
  textValue,
} from "@/features/mobile/WorkflowUI";
import { projectCode, projectTitle } from "@/features/mobile/mobile-utils";

export function ProjectHistoryPage() {
  useLanguage();
  const { projectId = "" } = useParams();
  const [search, setSearch] = useState("");
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  const history = useInfiniteQuery({
    queryKey: ["project", projectId, "history"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getProjectHistory(projectId, pageParam),
    getNextPageParam: (last) => last.next_cursor || undefined,
  });
  const all = history.data?.pages.flatMap((page) => page.items) || [];
  const rows = all.filter((row) =>
    [row.summary, row.action, row.actor_name, row.entity_type]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <MobilePageScaffold
      title={t("Projecthistorie")}
      subtitle={
        project.data
          ? t("{value0} · {value1}", { value0: projectCode(project.data), value1: projectTitle(project.data) })
          : t("Vastgelegde projectgebeurtenissen")
      }
      backTo={`/projecten/${projectId}/overzicht`}
    >
      <ProjectTabs projectId={projectId} active="historie" />
      <div className="wi-toolbar">
        <label className="wi-field">{t("Zoeken in geladen historie")}<Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("Gebeurtenis, uitvoerder of onderdeel")}
          />
        </label>
        <Button variant="secondary" onClick={() => void history.refetch()}>{t("Vernieuwen")}</Button>
      </div>
      <ResourceState
        loading={history.isPending}
        error={history.error}
        onRetry={() => void history.refetch()}
      />
      {history.data ? (
        <>
          <div className="wi-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>{t("Tijd")}</th>
                  <th>{t("Gebeurtenis")}</th>
                  <th>{t("Uitvoerder")}</th>
                  <th>{t("Bron")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.id}>
                    <td>{dateTime(entry.created_at)}</td>
                    <td>
                      <strong>{entry.summary || entry.action}</strong>
                      <small>{entry.action}</small>
                      {entry.details && Object.keys(entry.details).length ? (
                        <details className="wi-details">
                          <summary>{t("Details bekijken")}</summary>
                          <dl>
                            {Object.entries(entry.details)
                              .filter(
                                ([key]) =>
                                  !/token|password|secret|authorization/i.test(
                                    key,
                                  ),
                              )
                              .map(([key, value]) => (
                                <div key={key}>
                                  <dt>{key}</dt>
                                  <dd>
                                    {typeof value === "object"
                                      ? JSON.stringify(value)
                                      : textValue(value)}
                                  </dd>
                                </div>
                              ))}
                          </dl>
                        </details>
                      ) : null}
                    </td>
                    <td>
                      {entry.actor_name || entry.actor_id || t("Niet vastgelegd")}
                    </td>
                    <td>
                      {entry.entity_type || t("Project")}
                      <small>{entry.entity_id || projectId}</small>
                      {entry.revision ? (
                        <small title={entry.revision}>{t("Revisie ")}{entry.revision.slice(0, 12)}
                        </small>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length ? (
            <ResourceState
              empty={
                search
                  ? t("Geen gebeurtenissen voor deze zoekterm.")
                  : t("Nog geen vastgelegde gebeurtenissen.")
              }
            />
          ) : null}
          <div className="wi-pagination">
            <span>{all.length}{t(" gebeurtenissen geladen")}</span>
            {history.hasNextPage ? (
              <Button
                variant="secondary"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                {history.isFetchingNextPage
                  ? t("Laden…")
                  : t("Meer gebeurtenissen laden")}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </MobilePageScaffold>
  );
}
