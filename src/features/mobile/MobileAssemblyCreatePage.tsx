import { useAccess } from "@/hooks/useAccess";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { createProjectAssembly, getProject } from "@/api/projects";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { MobilePageScaffold } from "./MobilePageScaffold";
import { Message, ResourceState } from "./WorkflowUI";
import { projectCode, projectTitle } from "./mobile-utils";

export function MobileAssemblyCreatePage() {
  const writable = useAccess("projects.write");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { projectId = "" } = useParams();
  const [form, setForm] = useState({
    code: "",
    name: "",
    drawing_no: "",
    revision: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject(projectId),
  });
  async function save() {
    if (!writable || lock.current || !form.code.trim() || !form.name.trim())
      return;
    lock.current = true;
    setSaving(true);
    setError(null);
    try {
      await createProjectAssembly(projectId, {
        ...form,
        temp_id: requestId.current,
      });
      await qc.invalidateQueries({
        queryKey: ["project", projectId, "assemblies"],
      });
      await qc.invalidateQueries({ queryKey: ["projects", "overview"] });
      navigate(`/projecten/${projectId}/overzicht`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Onderdeel aanmaken mislukt.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return (
    <MobilePageScaffold
      title="Onderdeel toevoegen"
      subtitle={
        project.data
          ? `${projectCode(project.data)} · ${projectTitle(project.data)}`
          : "Je onderdeel blijft gekoppeld aan dit project."
      }
      backTo={`/projecten/${projectId}/overzicht`}
    >
      <ResourceState
        loading={project.isPending}
        error={project.error}
        onRetry={() => void project.refetch()}
      />
      {error ? <Message tone="error">{error}</Message> : null}
      <div className="wi-split">
        <Card className="wi-panel">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="wi-form-grid">
              {(
                [
                  ["code", "Onderdeelcode"],
                  ["name", "Naam"],
                  ["drawing_no", "Tekeningnummer"],
                  ["revision", "Revisie"],
                ] as const
              ).map(([key, title]) => (
                <label className="wi-field" key={key}>
                  {title}
                  <Input
                    value={form[key]}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, [key]: e.target.value }))
                    }
                    required={key === "code" || key === "name"}
                  />
                </label>
              ))}
            </div>
            <div className="wi-actions" style={{ marginTop: 24 }}>
              <Button
                type="submit"
                disabled={!writable || saving || !project.data}
              >
                {saving ? "Opslaan…" : "Onderdeel aanmaken"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(`/projecten/${projectId}/overzicht`)}
              >
                Annuleren
              </Button>
            </div>
          </form>
        </Card>
        <Card className="wi-panel">
          <h2>Binnen hetzelfde project</h2>
          <p className="wi-muted">
            Na opslaan staat het onderdeel in je projectoverzicht. Nieuwe lassen
            kunnen aan dit onderdeel worden gekoppeld.
          </p>
        </Card>
      </div>
    </MobilePageScaffold>
  );
}
