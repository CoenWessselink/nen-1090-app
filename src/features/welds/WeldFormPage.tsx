import { invalidateProjectWorkflow } from "@/features/mobile/workflowCache";
import { useAccess } from "@/hooks/useAccess";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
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
const code = (item: Row | undefined) =>
  item ? String(item.code || item.name || item.title || "") : "";
const list = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as Row).items)
      ? ((value as Row).items as Row[])
      : [];
export function WeldFormPage({ edit = false }: { edit?: boolean }) {
  const canCreateProjects = useAccess("projects.write");
  const { projectId = "", weldId = "" } = useParams();
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const projects = useQuery({
    queryKey: ["projects-weld-picker", search],
    queryFn: () => getProjects({ search, limit: 100 }),
    enabled: !projectId,
  });
  if (!projectId)
    return (
      <MobilePageScaffold
        title="Nieuwe las"
        subtitle="Kies het project waarin je de las wilt vastleggen."
        backTo="/projecten"
      >
        <Card>
          <label className="wi-field">
            Project zoeken
            <Input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <ResourceState
            loading={projects.isPending}
            error={projects.error}
            onRetry={() => projects.refetch()}
            empty={
              !projects.data?.items.length
                ? "Geen projecten gevonden."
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
            >
              Nieuw project
            </Button>
          ) : null}
        </Card>
      </MobilePageScaffold>
    );
  return (
    <WeldForm
      key={`${projectId}:${weldId || "new"}`}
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
  const writable = useAccess("welds.write");
  const navigate = useNavigate();
  const [queryParams, setQueryParams] = useSearchParams();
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
          <option value="">Selecteer {title.toLowerCase()}</option>
          {current && !known ? (
            <option value={current}>{current} · huidige koppeling</option>
          ) : null}
          {rows.map((item, index) => (
            <option
              key={String(item.id || item[valueKey] || index)}
              value={String(item[valueKey] || "")}
            >
              {label(item)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function save(startInspection: boolean) {
    if (!writable || lock.current) return;
    if (!form.weld_no.trim() || !form.execution_class) {
      setError("Vul het lasnummer en de executieklasse in.");
      return;
    }
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      const selectedWps = list(wps.data).find(
        (item) => String(item.id) === form.wps_id,
      );
      const material = list(materials.data).find(
        (item) => String(item.id) === form.material_id,
      );
      const welder = list(welders.data).find(
        (item) => String(item.id) === form.welder_id,
      );
      const payload = {
        project_id: projectId,
        assembly_id: form.assembly_id || null,
        weld_no: form.weld_no.trim(),
        weld_number: form.weld_no.trim(),
        location: form.location || null,
        execution_class: form.execution_class,
        process: form.process || null,
        wps_id: form.wps_id || null,
        wps: code(selectedWps) || form.wps || null,
        material_id: form.material_id || null,
        material: code(material) || form.material || null,
        welder_id: form.welder_id || null,
        welder_name: welder ? label(welder) : form.welders || null,
        welders: welder ? label(welder) : form.welders || null,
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
            "De server gaf geen las-ID terug. Controleer het lasoverzicht; herhaal deze aanmaak met dezelfde aanvraag.",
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
          "De las is opgeslagen. Herhaal alleen de mislukte uploads of ga verder met de opgeslagen las.",
        );
        return;
      }
      navigate(
        startInspection
          ? `/projecten/${projectId}/lassen/${id}/inspectie`
          : `/projecten/${projectId}/lassen`,
      );
    } catch (e) {
      setError(
        normalizeApiError(e, "Opslaan mislukt. Je invoer blijft behouden."),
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
      navigate(`/projecten/${projectId}/lassen`);
    } catch (e) {
      setError(normalizeApiError(e, "Las verwijderen mislukt."));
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
      title={edit ? "Las bewerken" : "Nieuwe las"}
      subtitle={String(
        project.data?.name || "Lasgegevens, uitvoering en bewijs",
      )}
      backTo={`/projecten/${projectId}/lassen`}
    >
      <ResourceState
        loading={project.isPending || (Boolean(initialId) && weld.isPending)}
        error={project.error || weld.error}
        onRetry={() => {
          void project.refetch();
          if (initialId) void weld.refetch();
        }}
      >
        {error ? <Message tone="error">{error}</Message> : null}
        {masterError ? (
          <Message tone="warning">
            Niet alle keuzelijsten zijn geladen. Bestaande koppelingen blijven
            behouden.{" "}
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
            >
              Opnieuw laden
            </Button>
          </Message>
        ) : null}
        {savedId && !edit ? (
          <Message tone="success">
            Las {form.weld_no} is opgeslagen. Nieuwe uploads blijven aan deze
            las gekoppeld.{" "}
            <Link to={`/projecten/${projectId}/lassen/${savedId}/inspectie`}>
              Verder naar inspectie
            </Link>
          </Message>
        ) : null}
        <div className="wi-split">
          <Card>
            <h2>Lasgegevens</h2>
            <div className="wi-form-grid">
              <label className="wi-field">
                Lasnummer *
                <Input
                  value={form.weld_no}
                  required
                  disabled={saving || !writable}
                  onChange={(e) => patch("weld_no", e.target.value)}
                />
              </label>
              {select("assembly_id", "Assemblage", list(assemblies.data))}
              <label className="wi-field">
                Executieklasse *
                <select
                  value={form.execution_class}
                  disabled={saving || !writable}
                  onChange={(e) => patch("execution_class", e.target.value)}
                >
                  <option value="">Kies de executieklasse</option>
                  {["EXC1", "EXC2", "EXC3", "EXC4"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="wi-field">
                Lasdatum
                <Input
                  type="date"
                  value={form.welded_at}
                  disabled={saving || !writable}
                  onChange={(e) => patch("welded_at", e.target.value)}
                />
                <small>
                  De inspectiedatum wordt bij een echte inspectie vastgelegd.
                </small>
              </label>
              {select("process", "Lasmethode", list(processes.data), "code")}
              {select("wps_id", "WPS", list(wps.data))}
              {select("material_id", "Materiaal", list(materials.data))}
              {select("welder_id", "Lasser", list(welders.data))}
              {select(
                "coordinator_id",
                "Lascoördinator",
                list(coordinators.data),
              )}
              <label className="wi-field">
                Locatie
                <Input
                  value={form.location}
                  disabled={saving || !writable}
                  onChange={(e) => patch("location", e.target.value)}
                />
              </label>
              <div className="wi-span-full">
                {select(
                  "template_id",
                  "Inspectietemplate",
                  list(templates.data),
                )}
                <small className="wi-muted">
                  De expliciete projectkoppeling wordt overgenomen. Controleer
                  of het gekozen template bij de uitvoering hoort.
                </small>
              </div>
            </div>
            {!form.template_id ? (
              <Message tone="warning">
                Je kunt de las vastleggen. Koppel een inspectietemplate voordat
                je de inspectie start.
              </Message>
            ) : null}
          </Card>
          <div className="wi-stack">
            <Card>
              <h2>Foto’s en bewijs</h2>
              <UploadQueuePanel
                entries={uploads.entries}
                onAdd={uploads.add}
                onRemove={uploads.remove}
                busy={saving || uploads.busy || !writable}
                accept="image/*"
                camera
              />
              {savedId ? (
                <WeldEvidencePanel
                  projectId={projectId}
                  weldId={savedId}
                  allowDelete={writable}
                />
              ) : (
                <p className="wi-muted">
                  De foto’s worden na het opslaan aan deze las gekoppeld.
                </p>
              )}
            </Card>
            <Card>
              <h2>Inspectie</h2>
              <InspectionStatus
                value={
                  weld.data?.inspection_status ||
                  weld.data?.result ||
                  weld.data?.status
                }
              />
              <p className="wi-muted">
                Het inspectieresultaat volgt uit de beoordeelde controlepunten.
              </p>
              <DetailList
                items={[
                  ["Project", textValue(project.data?.name)],
                  [
                    "Template",
                    form.template_id
                      ? label(
                          list(templates.data).find(
                            (item) => String(item.id) === form.template_id,
                          ) || { id: form.template_id },
                        )
                      : "Niet gekoppeld",
                  ],
                ]}
              />
              {savedId ? (
                <Link
                  to={`/projecten/${projectId}/lassen/${savedId}/inspectie`}
                >
                  Inspectie openen
                </Link>
              ) : null}
            </Card>
          </div>
        </div>
        <div className="wi-sticky-actions">
          <div className="wi-actions">
            <Button
              variant="secondary"
              disabled={saving || !writable}
              onClick={() => navigate(`/projecten/${projectId}/lassen`)}
            >
              Annuleren
            </Button>
            {edit ? (
              <Button
                variant="danger"
                disabled={saving || !writable}
                onClick={() => setRemove(true)}
              >
                Verwijderen
              </Button>
            ) : null}
          </div>
          <div className="wi-actions">
            <Button
              variant="secondary"
              disabled={saving || !writable}
              onClick={() => save(false)}
            >
              {saving
                ? "Opslaan…"
                : savedId && uploads.pending
                  ? "Opslaan en uploads hervatten"
                  : "Opslaan"}
            </Button>
            <Button
              disabled={saving || !writable || !form.template_id}
              onClick={() => save(true)}
            >
              Opslaan en inspecteren
            </Button>
          </div>
        </div>
      </ResourceState>
      <ConfirmDialog
        open={remove}
        title="Las verwijderen"
        description={`Las ${form.weld_no}, inspecties en foto’s worden verwijderd. Dit kan niet ongedaan worden gemaakt.`}
        danger
        confirmLabel="Las verwijderen"
        onConfirm={deleteCurrent}
        onClose={() => !saving && setRemove(false)}
      />
    </MobilePageScaffold>
  );
}
