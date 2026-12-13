import { t, useLanguage } from '@/i18n';
import { builtinTemplateText } from '@/utils/builtinTemplatePresentation';
import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { useAccess } from "@/hooks/useAccess";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { getAssemblies } from "@/api/assemblies";
import { getProject, getProjects } from "@/api/projects";
import {
  createWeld,
  deleteWeld,
  getWeld,
  updateWeld,
  uploadWeldPhoto,
} from "@/api/welds";
import {
  useInspectionTemplates,
  useMaterials,
  useProcesses,
  useWeldCoordinators,
  useWelders,
  useWps,
} from "@/hooks/useSettings";
import { ConfirmDialog } from "@/components/confirm-dialog/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "@/features/mobile/MobilePageScaffold";
import {
  DetailList,
  InspectionStatus,
  Message,
  ProjectTabs,
  ResourceState,
  textValue,
} from "@/features/mobile/WorkflowUI";
import {
  normalizeApiError,
  dispatchAppRefresh,
} from "@/features/mobile/mobile-utils";
import { UploadQueuePanel } from "@/features/mobile/UploadQueuePanel";
import { useUploadQueue } from "@/features/mobile/uploadQueue";
import { WeldEvidencePanel } from "./WeldEvidencePanel";
import { weldInspectionPath, worklistPath, worklistSearch } from "./weldWorklistModel";
import {
  currentWeldChoice, linkChanges, weldLinkPayload, type LinkChanges, type LinkKey,
} from "./weldSelections";
import "./weld-flow.css";

type Row = Record<string, unknown>;
type Form = {
  assembly_id: string;
  weld_no: string;
  process: string;
  material_id: string;
  material: string;
  welder_id: string;
  welders: string;
  location: string;
  execution_class: string;
  template_id: string;
  wps_id: string;
  wps: string;
  coordinator_id: string;
  welded_at: string;
};
const label = (item: Row) =>
  String(item.name || item.title || item.label || item.code || item.id || "");
const templateLabel = (item: Row) => builtinTemplateText(item, "name", label(item));
const list = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as Row).items)
      ? ((value as Row).items as Row[])
      : [];
export function WeldFormPage({ edit = false }: { edit?: boolean }) {
  useLanguage();
  const canCreateProjects = useAccess("projects.write");
  const canWriteWelds = useAccess("welds.write");
  const { projectId = "", weldId = "" } = useParams();
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const projects = useQuery({
    queryKey: ["projects-weld-picker", search],
    queryFn: () => getProjects({ search, limit: 100 }),
    enabled: !projectId && canWriteWelds,
  });
  if (!canWriteWelds && !weldId && !params.get("created")) {
    return <Navigate replace to={projectId ? worklistPath(projectId, worklistSearch(params.get("list"))) : "/projecten"} />;
  }
  if (!projectId)
    return (
      <MobilePageScaffold
        title={t("Nieuwe las")}
        subtitle={t("Kies het project waarin je de las wilt vastleggen.")}
        backTo="/projecten"
      >
        <Card>
          <label className="wi-field">{t("Project zoeken")}<Input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <ResourceState
            loading={projects.isPending}
            error={projects.error}
            onRetry={() => projects.refetch()}
            empty={
              !projects.data?.items.length
                ? t("Geen projecten gevonden.")
                : undefined
            }
          >
            <div className="wi-action-list">
              {projects.data?.items.map((project) => (
                <Link
                  className="wi-action-item"
                  key={project.id}
                  to={`/projecten/${project.id}/lassen/nieuw`}
                >
                  <strong>{String(project.name)}</strong>
                  <small>
                    {String(project.project_number || project.client || "")}
                  </small>
                </Link>
              ))}
            </div>
          </ResourceState>
          {canCreateProjects ? (
            <Button
              variant="secondary"
              onClick={() => navigate("/projecten/nieuw")}
            >{t("Nieuw project")}</Button>
          ) : null}
        </Card>
      </MobilePageScaffold>
    );
  return (
    <WeldForm
      key={`${projectId}:${weldId || "new"}:${params.get("entry") || ""}`}
      projectId={projectId}
      weldId={weldId || params.get("created") || ""}
      edit={edit}
      initialAssembly={params.get("assembly") || ""}
    />
  );
}
function WeldForm({
  projectId,
  weldId: initialId,
  edit,
  initialAssembly,
}: {
  projectId: string;
  weldId: string;
  edit: boolean;
  initialAssembly: string;
}) {
  useLanguage();
  const writable = useAccess("welds.write");
  const navigate = useNavigate();
  const [queryParams, setQueryParams] = useSearchParams();
  const listParams = worklistSearch(queryParams.get("list"));
  const returnPath = worklistPath(projectId, listParams);
  const cache = useQueryClient();
  const uploads = useUploadQueue();
  const lock = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const savedRef = useRef(initialId);
  const initialized = useRef(false);
  const [savedId, setSavedId] = useState(initialId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState(false);
  const [changes, setChanges] = useState<LinkChanges>({});
  const [form, setForm] = useState<Form>({
    assembly_id: initialAssembly,
    weld_no: "",
    process: "",
    material_id: "",
    material: "",
    welder_id: "",
    welders: "",
    location: "",
    execution_class: "",
    template_id: "",
    wps_id: "",
    wps: "",
    coordinator_id: "",
    welded_at: "",
  });
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
    refetchOnWindowFocus: false,
  });
  const weld = useQuery({
    queryKey: ["weld", projectId, initialId],
    queryFn: async () => (await getWeld(projectId, initialId)) as Row,
    enabled: Boolean(initialId),
    refetchOnWindowFocus: false,
  });
  const assemblies = useQuery({
    queryKey: ["assemblies-all", projectId],
    queryFn: () => getAssemblies(projectId),
  });
  const processes = useProcesses();
  const materials = useMaterials();
  const welders = useWelders();
  const wps = useWps();
  const coordinators = useWeldCoordinators();
  const templates = useInspectionTemplates();
  useEffect(() => {
    if (initialized.current || !project.data || (initialId && !weld.data))
      return;
    const source = (weld.data || project.data) as Row;
    const isNew = !initialId;
    const value = (...keys: string[]) =>
      String(
        keys
          .map((key) => source[key])
          .find((item) => item !== undefined && item !== null && item !== "") ||
          "",
      );
    setForm({
      assembly_id: value("assembly_id") || initialAssembly,
      weld_no: isNew ? "" : value("weld_no", "weld_number"),
      process: value("process"),
      material_id: value(
        ...(isNew ? ["default_material_id", "material_id"] : ["material_id"]),
      ),
      material: isNew ? "" : value("material"),
      welder_id: value(
        ...(isNew ? ["default_welder_id", "welder_id"] : ["welder_id"]),
      ),
      welders: isNew ? "" : value("welders", "welder_name"),
      location: isNew ? "" : value("location"),
      execution_class: value("execution_class", "executieklasse", "exc_class"),
      template_id: value(
        "runtime_template_id",
        "template_id",
        "inspection_template_id",
        "default_template_id",
      ),
      wps_id: value(...(isNew ? ["default_wps_id", "wps_id"] : ["wps_id"])),
      wps: isNew ? "" : value("wps"),
      coordinator_id: value(
        "coordinator_id",
        "welding_coordinator_id",
        "weld_coordinator_id",
      ),
      welded_at: isNew ? "" : value("welded_at", "weld_date").slice(0, 10),
    });
    initialized.current = true;
  }, [project.data, weld.data, initialId, initialAssembly]);
  const patch = (key: keyof Form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const catalogs = {
    wps_id: list(wps.data), material_id: list(materials.data), welder_id: list(welders.data),
  };
  const currentWps = changes.wps_id ?? currentWeldChoice("wps_id", form, catalogs.wps_id);

  function linkSelect(key: LinkKey, title: string) {
    const rows = catalogs[key];
    const original = currentWeldChoice(key, form, rows);
    const selected = changes[key] ?? original;
    const hasOption = (id: string) => rows.some(item => String(item.id) === id);
    return (
      <label className="wi-field">
        {title}
        <select
          value={selected.id}
          disabled={saving || !writable}
          onChange={event => {
            const id = event.target.value;
            setChanges(previous => linkChanges(previous, key, id, original, rows));
          }}
        >
          <option value="">{t("Selecteer ")}{title.toLowerCase()}</option>
          {original.id && !hasOption(original.id) && (
            <option value={original.id}>{original.text || original.id}{t(" · huidige koppeling")}</option>
          )}
          {selected.id && selected.id !== original.id && !hasOption(selected.id) && (
            <option value={selected.id}>{selected.text}</option>
          )}
          {rows.filter(item => item.id).map(item => (
            <option key={String(item.id)} value={String(item.id)}>{label(item)}</option>
          ))}
        </select>
      </label>
    );
  }
  function select(
    key: keyof Form,
    title: string,
    rows: Row[],
    valueKey = "id",
  ) {
    const current = form[key];
    const known = rows.some((item) => String(item[valueKey] || "") === current);
    return (
      <label className="wi-field">
        {title}
        <select
          value={current}
          disabled={saving || !writable}
          onChange={(event) => patch(key, event.target.value)}
        >
          <option value="">{t("Selecteer ")}{title.toLowerCase()}</option>
          {current && !known ? (
            <option value={current}>{current}{t(" · huidige koppeling")}</option>
          ) : null}
          {rows.map((item, index) => (
            <option
              key={String(item.id || item[valueKey] || index)}
              value={String(item[valueKey] || "")}
            >
              {key === "template_id" ? builtinTemplateText(item, "name", label(item)) : label(item)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function save(destination: "inspect" | "another" | "list") {
    if (!writable || lock.current) return;
    if (!form.weld_no.trim() || !form.execution_class) {
      setError(t("Vul het lasnummer en de executieklasse in."));
      return;
    }
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      const payload = {
        project_id: projectId,
        assembly_id: form.assembly_id || null,
        weld_no: form.weld_no.trim(),
        weld_number: form.weld_no.trim(),
        location: form.location || null,
        execution_class: form.execution_class,
        process: form.process || null,
        ...weldLinkPayload(form, changes, catalogs, Boolean(initialId)),
        coordinator_id: form.coordinator_id || null,
        welding_coordinator_id: form.coordinator_id || null,
        template_id: form.template_id || null,
        inspection_template_id: form.template_id || null,
        welded_at: form.welded_at || null,
      };
      let id = savedRef.current;
      if (id) await updateWeld(projectId, id, payload);
      else {
        const result = (await createWeld(
          projectId,
          {
            ...payload,
            status: "niet_gecontroleerd",
            client_request_id: requestId.current,
          },
          requestId.current,
        )) as Row;
        const nested =
          result.weld && typeof result.weld === "object"
            ? (result.weld as Row)
            : {};
        id = String(result.id || result.weld_id || nested.id || "");
        if (!id)
          throw new Error(
            t("De server gaf geen las-ID terug. Controleer het lasoverzicht; herhaal deze aanmaak met dezelfde aanvraag."),
          );
        savedRef.current = id;
        setSavedId(id);
      }
      const completed = await uploads.run((file) =>
        uploadWeldPhoto(projectId, id, file),
      );
      await invalidateProjectWorkflow(cache, projectId);
      await cache.invalidateQueries({
        queryKey: ["weld-attachments", projectId, id],
      });
      dispatchAppRefresh({
        scope: "welds",
        projectId,
        weldId: id,
        reason: "weld-saved",
      });
      if (!completed) {
        if (!edit && queryParams.get("created") !== id) {
          const nextParams = new URLSearchParams(queryParams);
          nextParams.set("created", id);
          setQueryParams(nextParams, { replace: true });
        }
        setError(
          t("De las is opgeslagen. Herhaal alleen de mislukte uploads of ga verder met de opgeslagen las."),
        );
        return;
      }
      if (destination === "another") {
        const nextParams = new URLSearchParams();
        if (form.assembly_id) nextParams.set("assembly", form.assembly_id);
        if (listParams.size) nextParams.set("list", listParams.toString());
        nextParams.set("entry", crypto.randomUUID());
        nextParams.set("saved", form.weld_no.trim());
        navigate(`/projecten/${projectId}/lassen/nieuw?${nextParams}`, { replace: true });
      } else navigate(destination === "inspect" ? weldInspectionPath(projectId, id, listParams) : returnPath);
    } catch (e) {
      setError(
        normalizeApiError(e, t("Opslaan mislukt. Je invoer blijft behouden.")),
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function deleteCurrent() {
    if (!writable || !savedRef.current || lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      await deleteWeld(projectId, savedRef.current);
      await invalidateProjectWorkflow(cache, projectId);
      navigate(returnPath);
    } catch (e) {
      setError(normalizeApiError(e, t("Las verwijderen mislukt.")));
    } finally {
      lock.current = false;
      setSaving(false);
      setRemove(false);
    }
  }
  const masterError = [
    processes,
    materials,
    welders,
    wps,
    coordinators,
    templates,
  ].find((query) => query.isError)?.error;
  return (
    <MobilePageScaffold
      title={!writable ? t("Lasgegevens") : edit ? t("Las bewerken") : t("Nieuwe las")}
      subtitle={String(
        project.data?.name || t("Lasgegevens, uitvoering en bewijs"),
      )}
      backTo={returnPath}
    >
      <ProjectTabs projectId={projectId} active="lassen" />
      {queryParams.get("saved") && !savedId ? <Message tone="success">{t("Las {number} is opgeslagen. Voeg nu de volgende las toe.", { number: queryParams.get("saved") || "" })}</Message> : null}
      <ResourceState
        loading={!initialized.current && (project.isPending || (Boolean(initialId) && weld.isPending))}
        error={project.error || weld.error}
        onRetry={() => {
          void project.refetch();
          if (initialId) void weld.refetch();
        }}
      >
        {error ? <Message tone="error">{error}</Message> : null}
        {masterError ? (
          <Message tone="warning">{t("Niet alle keuzelijsten zijn geladen. Bestaande koppelingen blijven behouden.")}{" "}
            <Button
              variant="secondary"
              onClick={() => {
                [
                  processes,
                  materials,
                  welders,
                  wps,
                  coordinators,
                  templates,
                ].forEach((query) => {
                  void query.refetch();
                });
              }}
            >{t("Opnieuw laden")}</Button>
          </Message>
        ) : null}
        {savedId && !edit ? (
          <Message tone="success">{t("Las ")}{form.weld_no}{t(" is opgeslagen. Nieuwe uploads blijven aan deze las gekoppeld.")}{" "}
            <Link to={`/projecten/${projectId}/lassen/${savedId}/inspectie`}>{t("Verder naar inspectie")}</Link>
          </Message>
        ) : null}
        <div className="wi-split">
          <Card>
            <h2>{t("Lasgegevens")}</h2>
            <div className="wi-form-grid">
              <label className="wi-field">{t("Lasnummer *")}<Input
                  value={form.weld_no}
                  required
                  disabled={saving || !writable}
                  onChange={(e) => patch("weld_no", e.target.value)}
                />
              </label>
              {select("assembly_id", t("Assemblage"), list(assemblies.data))}
              <label className="wi-field">{t("Locatie")}<Input value={form.location} disabled={saving || !writable} onChange={(e) => patch("location", e.target.value)} /></label>
            </div>
            <div className="wi-inspection-context">
              <span>{t("Uitgangspunten")}</span><strong>{form.execution_class || t("Niet ingesteld")}</strong>
              <span>{form.template_id ? templateLabel(list(templates.data).find(item => String(item.id) === form.template_id) || { id: form.template_id }) : t("Template niet gekoppeld")}</span>
              <span>{currentWps.text || currentWps.id || t("WPS niet gekoppeld")}</span>
            </div>
            <details className="wi-weld-defaults" open={edit || !form.execution_class || !form.template_id ? true : undefined}>
              <summary>{t("Uitgangspunten voor deze las bekijken of wijzigen")}</summary>
              <p className="wi-muted">{t("De gekozen projectuitgangspunten worden overgenomen. Pas alleen aan wat voor deze las anders is.")}</p>
              <div className="wi-form-grid">
              <label className="wi-field">{t("Executieklasse *")}<select
                  value={form.execution_class}
                  disabled={saving || !writable}
                  onChange={(e) => patch("execution_class", e.target.value)}
                >
                  <option value="">{t("Kies de executieklasse")}</option>
                  {["EXC1", "EXC2", "EXC3", "EXC4"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="wi-field">{t("Lasdatum")}<Input
                  type="date"
                  value={form.welded_at}
                  disabled={saving || !writable}
                  onChange={(e) => patch("welded_at", e.target.value)}
                />
                <small>{t("De inspectiedatum wordt bij een echte inspectie vastgelegd.")}</small>
              </label>
              {select("process", t("Lasmethode"), list(processes.data), "code")}
              {linkSelect("wps_id", "WPS")}
              {linkSelect("material_id", t("Materiaal"))}
              {linkSelect("welder_id", t("Lasser"))}
              {select(
                "coordinator_id",
                t("Lascoördinator"),
                list(coordinators.data),
              )}
              <div className="wi-span-full">
                {select(
                  "template_id",
                  t("Inspectietemplate"),
                  list(templates.data),
                )}
                <small className="wi-muted">{t("De expliciete projectkoppeling wordt overgenomen. Controleer of het gekozen template bij de uitvoering hoort.")}</small>
              </div>
              </div>
            </details>
            {!form.template_id ? (
              <Message tone="warning">{t("Je kunt de las vastleggen. Koppel een inspectietemplate voordat je de inspectie start.")}</Message>
            ) : null}
          </Card>
          <div className="wi-stack">
            <Card>
              <h2>{t("Foto’s en bewijs")}</h2>
              {writable && (
                <UploadQueuePanel
                  entries={uploads.entries}
                  onAdd={uploads.add}
                  onRemove={uploads.remove}
                  busy={saving || uploads.busy}
                  accept="image/*"
                  camera
                />
              )}
              {savedId ? (
                <WeldEvidencePanel
                  projectId={projectId}
                  weldId={savedId}
                  allowDelete={writable}
                />
              ) : (
                <p className="wi-muted">{t("De foto’s worden na het opslaan aan deze las gekoppeld.")}</p>
              )}
            </Card>
            <Card>
              <h2>{t("Inspectie")}</h2>
              <InspectionStatus
                value={
                  weld.data?.inspection_status ||
                  weld.data?.result ||
                  weld.data?.status
                }
              />
              <p className="wi-muted">{t("Het inspectieresultaat volgt uit de beoordeelde controlepunten.")}</p>
              <DetailList
                items={[
                  [t("Project"), textValue(project.data?.name)],
                  [
                    t("Template"),
                    form.template_id
                      ? templateLabel(
                          list(templates.data).find(
                            (item) => String(item.id) === form.template_id,
                          ) || { id: form.template_id },
                        )
                      : t("Niet gekoppeld"),
                  ],
                ]}
              />
              {savedId ? (
                <Link
                  to={`/projecten/${projectId}/lassen/${savedId}/inspectie`}
                >{t("Inspectie openen")}</Link>
              ) : null}
            </Card>
          </div>
        </div>
        {writable && (
          <div className="wi-sticky-actions">
            <div className="wi-actions">
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => navigate(returnPath)}
              >{t("Annuleren")}</Button>
              {edit ? (
                <Button
                  variant="danger"
                  disabled={saving}
                  onClick={() => setRemove(true)}
                >{t("Verwijderen")}</Button>
              ) : null}
            </div>
            <div className="wi-actions">
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => save("list")}
              >
                {saving
                  ? t("Opslaan…")
                  : savedId && uploads.pending
                    ? t("Opslaan en uploads hervatten")
                    : t("Opslaan")}
              </Button>
              {!edit ? <Button variant="secondary" disabled={saving} onClick={() => save("another")}>{t("Opslaan en nog een las")}</Button> : null}
              <Button
                disabled={saving || !form.template_id}
                onClick={() => save("inspect")}
              >{t("Opslaan en controleren")}</Button>
            </div>
          </div>
        )}
      </ResourceState>
      <ConfirmDialog
        open={remove}
        title={t("Las verwijderen")}
        description={t("Las {value0}, inspecties en foto’s worden verwijderd. Dit kan niet ongedaan worden gemaakt.", { value0: form.weld_no })}
        danger
        confirmLabel={t("Las verwijderen")}
        onConfirm={deleteCurrent}
        onClose={() => !saving && setRemove(false)}
      />
    </MobilePageScaffold>
  );
}
