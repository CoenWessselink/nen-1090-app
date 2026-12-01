import { useAccess } from "@/hooks/useAccess";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { createProject, getProject, updateProject } from "@/api/projects";
import {
  getNormProfiles,
  getProjectNormSelection,
  getNormSystems,
  setProjectNormSelection,
} from "@/api/norms";
import {
  useInspectionTemplates,
  useMaterials,
  useWeldCoordinators,
  useWelders,
  useWps,
} from "@/hooks/useSettings";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { DetailList, Message, ResourceState } from "./WorkflowUI";
import { dispatchAppRefresh } from "./mobile-utils";
import type { ProjectFormValues } from "@/types/forms";

const initial = (): ProjectFormValues => ({
  projectnummer: "",
  name: "",
  client_name: "",
  execution_class: "",
  status: "concept",
  start_date: "",
  end_date: "",
  inspection_template_id: "",
  norm_system_id: "",
  norm_profile_id: "",
  iso3834_level: "",
  iso5817_level: "",
  coordinator_id: "",
  default_wps_id: "",
  default_material_id: "",
  default_welder_id: "",
});
const label = (item: Record<string, unknown>) =>
  [
    item.code,
    item.name || item.title || item.full_name,
    item.version ? `v${item.version}` : "",
  ]
    .filter(Boolean)
    .join(" · ") || String(item.id);

export function MobileProjectCreatePage() {
  const { projectId = "" } = useParams();
  return <ProjectForm key={projectId || "new"} projectId={projectId} />;
}
function ProjectForm({ projectId }: { projectId: string }) {
  const writable = useAccess("projects.write");
  const edit = Boolean(projectId);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState(initial);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState(projectId);
  const savedRef = useRef(projectId);
  const initialized = useRef(false);
  const saveLock = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const templates = useInspectionTemplates();
  const wps = useWps();
  const materials = useMaterials();
  const welders = useWelders();
  const coordinators = useWeldCoordinators();
  const norms = useQuery({
    queryKey: ["project-form", "norm-options"],
    queryFn: async () => {
      const [systems, profiles] = await Promise.all([
        getNormSystems(),
        getNormProfiles({ active: true }),
      ]);
      return { systems, profiles };
    },
  });
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
    enabled: edit,
    refetchOnWindowFocus: false,
  });
  const selection = useQuery({
    queryKey: ["project", projectId, "norm-selection"],
    queryFn: () => getProjectNormSelection(projectId),
    enabled: edit,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (
      !project.data ||
      initialized.current ||
      selection.isPending ||
      selection.isError
    )
      return;
    initialized.current = true;
    const p = project.data;
    setForm({
      ...initial(),
      projectnummer: String(p.projectnummer || p.code || ""),
      name: p.name || "",
      client_name: p.client_name || "",
      execution_class: String(p.execution_class || ""),
      status: p.status || "concept",
      start_date: String(p.start_date || "").slice(0, 10),
      end_date: String(p.end_date || "").slice(0, 10),
      inspection_template_id: String(
        p.inspection_template_id || p.default_template_id || "",
      ),
      norm_system_id: String(
        selection.data?.norm_system_id || p.norm_system_id || "",
      ),
      norm_profile_id: String(
        selection.data?.norm_profile_id || p.norm_profile_id || "",
      ),
      iso3834_level: String(p.iso3834_level || ""),
      iso5817_level: String(p.iso5817_level || ""),
      coordinator_id: String(p.coordinator_id || ""),
      default_wps_id: String(p.default_wps_id || p.wps_id || ""),
      default_material_id: String(p.default_material_id || p.material_id || ""),
      default_welder_id: String(p.default_welder_id || p.welder_id || ""),
    });
  }, [project.data, selection.data, selection.isPending, selection.isError]);
  function patch<K extends keyof ProjectFormValues>(
    key: K,
    value: ProjectFormValues[K],
  ) {
    setForm((v) => ({ ...v, [key]: value }));
  }
  const basicValid = Boolean(
    form.name.trim() && form.projectnummer.trim() && form.client_name.trim(),
  );
  const datesValid =
    !form.end_date || !form.start_date || form.end_date >= form.start_date;
  const options = (templates.data?.items || []) as Array<
    Record<string, unknown>
  >;
  const filtered = options;
  const backTo = savedId ? `/projecten/${savedId}/overzicht` : "/projecten";
  const pick = (
    key: keyof ProjectFormValues,
    title: string,
    rows: Array<Record<string, unknown>>,
    placeholder: string,
  ) => (
    <label className="wi-field">
      {title}
      <select
        value={String(form[key] || "")}
        onChange={(e) => patch(key, e.target.value)}
      >
        <option value="">{placeholder}</option>
        {rows.map((row) => (
          <option key={String(row.id)} value={String(row.id)}>
            {label(row)}
          </option>
        ))}
      </select>
    </label>
  );
  function next() {
    if (step === 0 && !basicValid) {
      setError("Vul projectnummer, projectnaam en opdrachtgever in.");
      return;
    }
    if (step === 1 && (!form.execution_class || !datesValid)) {
      setError(
        !datesValid
          ? "De einddatum ligt vóór de startdatum."
          : "Kies de uitvoeringsklasse voor dit project.",
      );
      return;
    }
    setError(null);
    setStep(Math.min(2, step + 1));
  }
  async function save() {
    if (
      !writable ||
      saveLock.current ||
      !basicValid ||
      !form.execution_class ||
      !datesValid
    )
      return;
    saveLock.current = true;
    setSaving(true);
    setError(null);
    try {
      const coordinator = (coordinators.data?.items || []).find(
        (row) => String(row.id) === form.coordinator_id,
      );
      const payload = {
        ...form,
        coordinator_name: coordinator ? String(coordinator.name || "") : "",
      };
      const result = savedRef.current
        ? await updateProject(savedRef.current, payload)
        : await createProject(payload, requestId.current);
      const id = String(result.id || savedRef.current || "");
      if (!id)
        throw new Error(
          "De server gaf geen project-ID terug. Controleer het projectoverzicht voordat je verdergaat.",
        );
      savedRef.current = id;
      setSavedId(id);
      if (form.norm_profile_id || edit)
        await setProjectNormSelection(id, {
          norm_system_id: form.norm_system_id || null,
          norm_profile_id: form.norm_profile_id || null,
          exc_class: form.execution_class,
          iso3834_level: form.iso3834_level || undefined,
          iso5817_level: form.iso5817_level || undefined,
        });
      await qc.invalidateQueries({ queryKey: ["projects"] });
      await qc.invalidateQueries({ queryKey: ["project", id] });
      dispatchAppRefresh({ scope: "projects", projectId: id });
      navigate(`/projecten/${id}/overzicht`, { replace: true });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Project opslaan mislukt. Je invoer blijft behouden.",
      );
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }
  return (
    <MobilePageScaffold
      title={edit ? "Project wijzigen" : "Nieuw project"}
      subtitle="Alleen noodzakelijke velden eerst; details kun je later aanvullen."
      backTo={backTo}
    >
      <ResourceState
        loading={edit && (project.isPending || selection.isPending)}
        error={project.error || selection.error}
        onRetry={() => {
          void project.refetch();
          void selection.refetch();
        }}
      />
      {error ? <Message tone="error">{error}</Message> : null}
      {savedId && !edit && error ? (
        <Message tone="warning">
          Het project is al opgeslagen. Opnieuw proberen werkt ditzelfde project
          bij en rondt de normkoppeling af.
        </Message>
      ) : null}
      {!project.isError && (!edit || project.data) ? (
        <>
          <nav className="wi-tabs" aria-label="Project aanmaken">
            {["Projectgegevens", "Uitgangspunten", "Controleren"].map(
              (title, index) => (
                <button
                  key={title}
                  type="button"
                  aria-selected={step === index}
                  disabled={saving || index > step}
                  onClick={() => setStep(index)}
                >
                  {index + 1} · {title}
                </button>
              ),
            )}
          </nav>
          <div className="wi-split">
            <Card className="wi-panel">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (step === 2) void save();
                  else next();
                }}
              >
                {step === 0 ? (
                  <div className="wi-form-grid">
                    <label className="wi-field">
                      Projectnummer
                      <Input
                        value={form.projectnummer}
                        onChange={(e) => patch("projectnummer", e.target.value)}
                        required
                        autoComplete="off"
                      />
                    </label>
                    <label className="wi-field">
                      Projectnaam
                      <Input
                        value={form.name}
                        onChange={(e) => patch("name", e.target.value)}
                        required
                      />
                    </label>
                    <label className="wi-field wi-span-full">
                      Opdrachtgever
                      <Input
                        value={form.client_name}
                        onChange={(e) => patch("client_name", e.target.value)}
                        required
                        autoComplete="off"
                      />
                    </label>
                    <label className="wi-field">
                      Startdatum
                      <Input
                        type="date"
                        value={form.start_date}
                        onChange={(e) => patch("start_date", e.target.value)}
                      />
                    </label>
                    <label className="wi-field">
                      Einddatum
                      <Input
                        type="date"
                        value={form.end_date}
                        min={form.start_date || undefined}
                        onChange={(e) => patch("end_date", e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}
                {step === 1 ? (
                  <div className="wi-stack">
                    <ResourceState
                      loading={norms.isPending}
                      error={norms.error}
                      onRetry={() => void norms.refetch()}
                    />
                    {[templates, wps, materials, welders, coordinators].some(
                      (q) => q.isError,
                    ) ? (
                      <Message tone="warning">
                        Niet alle stamgegevens zijn geladen. Controleer de
                        ontbrekende keuzelijst voordat je die koppeling wijzigt.
                      </Message>
                    ) : null}
                    <div className="wi-form-grid">
                      <label className="wi-field">
                        Uitvoeringsklasse
                        <select
                          value={form.execution_class}
                          onChange={(e) =>
                            setForm((v) => ({
                              ...v,
                              execution_class: e.target.value,
                            }))
                          }
                          required
                        >
                          <option value="">Expliciet selecteren</option>
                          {["EXC1", "EXC2", "EXC3", "EXC4"].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                      {pick(
                        "norm_system_id",
                        "Normsysteem",
                        norms.data?.systems || [],
                        "Later kiezen",
                      )}
                      <label className="wi-field">
                        Normprofiel
                        <select
                          value={form.norm_profile_id || ""}
                          onChange={(e) => {
                            const p = norms.data?.profiles.find(
                              (r) => r.id === e.target.value,
                            );
                            setForm((v) => ({
                              ...v,
                              norm_profile_id: e.target.value,
                              execution_class:
                                p?.exc_class || v.execution_class,
                              iso3834_level: p?.iso3834_level || "",
                              iso5817_level: p?.iso5817_level || "",
                              inspection_template_id: "",
                            }));
                          }}
                        >
                          <option value="">Later kiezen</option>
                          {norms.data?.profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.code} · {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {pick(
                        "inspection_template_id",
                        "Inspectietemplate",
                        filtered,
                        "Nog niet gekoppeld",
                      )}
                      {pick(
                        "default_wps_id",
                        "Standaard WPS",
                        wps.data?.items || [],
                        "Geen standaard WPS",
                      )}
                      {pick(
                        "default_material_id",
                        "Standaard materiaal",
                        materials.data?.items || [],
                        "Geen standaard materiaal",
                      )}
                      {pick(
                        "default_welder_id",
                        "Standaard lasser",
                        welders.data?.items || [],
                        "Geen standaard lasser",
                      )}
                      {pick(
                        "coordinator_id",
                        "Lascoördinator",
                        coordinators.data?.items || [],
                        "Later kiezen",
                      )}
                    </div>
                    <DetailList
                      items={[
                        ["ISO 3834", form.iso3834_level],
                        ["ISO 5817", form.iso5817_level],
                      ]}
                    />
                    {!form.inspection_template_id ? (
                      <Message>
                        Een inspectie kan pas starten zodra de juiste template
                        is gekoppeld. Je project wordt als concept vastgelegd.
                      </Message>
                    ) : null}
                  </div>
                ) : null}
                {step === 2 ? (
                  <div className="wi-stack">
                    <h2>Controleer je project</h2>
                    <DetailList
                      items={[
                        ["Project", `${form.projectnummer} · ${form.name}`],
                        ["Opdrachtgever", form.client_name],
                        ["Uitvoeringsklasse", form.execution_class],
                        [
                          "Normprofiel",
                          norms.data?.profiles.find(
                            (p) => p.id === form.norm_profile_id,
                          )?.name,
                        ],
                        [
                          "Template",
                          options.find(
                            (p) => String(p.id) === form.inspection_template_id,
                          )
                            ? label(
                                options.find(
                                  (p) =>
                                    String(p.id) ===
                                    form.inspection_template_id,
                                )!,
                              )
                            : "Nog niet gekoppeld",
                        ],
                        [
                          "Start / einddatum",
                          `${form.start_date || "Niet vastgelegd"} / ${form.end_date || "Niet vastgelegd"}`,
                        ],
                      ]}
                    />
                    <Message>
                      {edit
                        ? "De gekozen basis geldt voor toekomstige inspecties. Bestaande resultaten behouden hun eigen bronversie."
                        : "Project aanmaken legt de basis vast. Er worden geen inspecties automatisch goedgekeurd."}
                    </Message>
                  </div>
                ) : null}
                <div className="wi-actions" style={{ marginTop: 24 }}>
                  <Button
                    type="submit"
                    disabled={
                      saving ||
                      !writable ||
                      (edit && (selection.isPending || selection.isError))
                    }
                  >
                    {saving
                      ? "Opslaan…"
                      : step === 2
                        ? edit
                          ? "Wijzigingen opslaan"
                          : savedId
                            ? "Opslaan afronden"
                            : "Project aanmaken"
                        : "Verder"}
                  </Button>
                  {step > 0 ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving}
                      onClick={() => setStep(step - 1)}
                    >
                      Terug
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => navigate(backTo)}
                  >
                    Annuleren
                  </Button>
                </div>
              </form>
            </Card>
            <Card className="wi-panel">
              <h2>{step === 2 ? "Na het opslaan" : "Je begint klein"}</h2>
              <p className="wi-muted">
                {step === 2
                  ? "Je opent het projectoverzicht. Daar voeg je onderdelen, lassen en documenten toe binnen dezelfde projectcontext."
                  : "Leg de basis vast en kies bewust de controlebasis. Koppelingen blijven beschikbaar bij het toevoegen van lassen."}
              </p>
            </Card>
          </div>
        </>
      ) : null}
    </MobilePageScaffold>
  );
}
