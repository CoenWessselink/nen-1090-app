import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WeldInspectionDetailPage } from "@/features/welds/WeldInspectionDetailPage";
import { initialInspectionProposals, isNewWeld, missingProposalInput } from "@/features/welds/inspectionProposals";
import { normalizeInspectionPayload, type EvidenceInspectionRun } from "@/api/inspectionRuntime";
import { ApiError } from "@/api/client";

const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), list: vi.fn(), runtime: vi.fn(), writable: true }));
vi.mock("@/api/client", async original => ({
  ...(await original<Record<string, unknown>>()), apiRequest: api.runtime,
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => api.writable }));
vi.mock("@/api/projects", () => ({ getProject: async () => ({ id: "p", name: "Testproject" }), getProjectWelds: api.list }));
vi.mock("@/api/welds", () => ({
  getWeld: async () => ({ id: "w", weld_no: "L-001", status: "niet_gecontroleerd" }),
  getWeldAttachments: async () => [], uploadWeldEvidence: vi.fn(),
}));
vi.mock("@/api/inspectionRuntime", async original => ({
  ...(await original<Record<string, unknown>>()),
  getSafeWeldInspection: api.read, saveSafeWeldInspection: api.save,
}));

const blank = { code: "A", label: "Lasoppervlak", required: true, status: "niet_gecontroleerd", result: "niet_gecontroleerd", approved: false };
const raw = {
  id: null, template_id: "template", persisted: false, revision: null, status: "niet_gecontroleerd",
  checks: [blank, { ...blank, code: "B", label: "Aansluiting" }, { ...blank, code: "C", label: "Laslengte" }],
};
function draft() {
  return normalizeInspectionPayload(structuredClone(raw), "p", "w")!;
}
const button = (name: string) => screen.getByRole("button", { name, exact: true });
function mount() {
  const router = createMemoryRouter([
    { path: "/projecten/:projectId/lassen/:weldId/inspectie", element: <WeldInspectionDetailPage /> },
    { path: "/projecten/:projectId/ce-v2", element: <h1>Rapportage</h1> },
    { path: "/projecten/:projectId/lassen", element: <h1>Laslijst</h1> },
  ], { initialEntries: ["/projecten/p/lassen/w/inspectie"] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

beforeEach(() => {
  api.writable = true;
  api.runtime.mockReset();
  api.list.mockReset().mockResolvedValue({ items: [{ id: "w", inspection_status: "conform" }] });
  api.read.mockReset().mockResolvedValue(draft());
  api.save.mockReset().mockImplementation(async (_project, _weld, body) => ({
    ...draft(), id: "saved", revision: "r1", persisted: true, sections: [{ code: "VT", items: body.results }],
  }));
});

it("renders green suggestions without counting or saving them as actual checks", async () => {
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  expect(screen.getAllByRole("option", { name: /Conform \(voorstel\)/ })).toHaveLength(3);
  expect(api.runtime).not.toHaveBeenCalled();
  expect(button("Conform")).toHaveClass("wi-proposed-result");
  expect(button("Conform")).toHaveAttribute("aria-pressed", "false");
  expect(button("Niet gecontroleerd")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  expect(button("Groen bevestigen en opslaan (3)")).toBeEnabled();
  expect(api.save).not.toHaveBeenCalled();
  await user.click(button("Tussentijds opslaan"));
  await screen.findByText("Opgeslagen versie");
  expect(api.save.mock.calls[0][2].results).toEqual(draft().results);
  expect(screen.queryByText(/Groen bevestigen en opslaan/)).toBeNull();
});

it("confirms only the remaining suggestions and preserves the deviation and notes", async () => {
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  await user.click(button("Niet conform"));
  await user.type(screen.getByLabelText("Toelichting / afwijking"), "Rand");
  await user.type(screen.getByLabelText("Algemene opmerkingen"), "Las A");
  api.list.mockResolvedValue({ items: [{ id: "w", inspection_status: "not_conform" }] });
  await user.click(button("Groen bevestigen en opslaan (2)"));
  await screen.findByRole("heading", { name: "Laslijst" });
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(api.save.mock.calls[0][2]).toMatchObject({
    expected_revision: null, notes: "Las A",
    results: [{ result: "not_conform", comment: "Rand" }, { result: "conform" }, { result: "conform" }],
  });
});

it("waits for one successful write before counting the proposals or going to the report", async () => {
  let finish: (value: EvidenceInspectionRun) => void = () => undefined;
  api.save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const user = mount();
  const confirm = await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  await user.dblClick(confirm);
  expect(api.save).toHaveBeenCalledTimes(1);
  const rows = api.save.mock.calls[0][2].results;
  expect(rows).toMatchObject([{ result: "conform" }, { result: "conform" }, { result: "conform" }]);
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  expect(api.list).not.toHaveBeenCalled();
  finish({ ...draft(), revision: "saved", persisted: true, sections: [{ code: "VT", items: rows }] });
  await screen.findByRole("heading", { name: "Rapportage" });
  expect(api.list).toHaveBeenCalledTimes(1);
});

it("keeps manual unchecking and in-control results outside group acceptance", async () => {
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  await user.click(button("Conform"));
  await user.click(button("Niet gecontroleerd"));
  await user.click(button("Volgende controle"));
  await user.click(button("In controle"));
  expect(button("Groen bevestigen en opslaan (1)")).toBeDisabled();
  expect(button("In controle")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await user.click(button("Volgende controle"));
  await user.click(button("Niet gecontroleerd"));
  expect(screen.queryByText(/Groen bevestigen en opslaan/)).toBeNull();
  expect(button("Opslaan en volgende las")).toBeDisabled();
  expect(api.save).not.toHaveBeenCalled();
});

it("preserves prior edits and unconfirmed suggestions on rejection without advancing", async () => {
  api.save.mockRejectedValueOnce(new ApiError("Inspectie afgewezen", 422));
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  await user.click(button("Niet conform"));
  await user.type(screen.getByLabelText("Toelichting / afwijking"), "Rand");
  await user.click(button("Groen bevestigen en opslaan (2)"));
  await screen.findByText("Inspectie afgewezen");
  expect(screen.getByLabelText("Toelichting / afwijking")).toHaveValue("Rand");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
  expect(button("Groen bevestigen en opslaan (2)")).toBeEnabled();
  expect(api.list).not.toHaveBeenCalled();
});

it("keeps missing measurements and mandatory evidence out of confirmation", async () => {
  const run = draft();
  run.sections![0].items![0].input_type = "measurement";
  run.sections![0].items![1].requires_photo = true;
  api.read.mockResolvedValue(run);
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (1)" });
  expect(screen.getByText(/Vul de meetwaarde in/)).toBeVisible();
  expect(button("Groen bevestigen en opslaan (1)")).toBeDisabled();
  await user.type(screen.getByLabelText("Gemeten waarde"), "0");
  expect(button("Groen bevestigen en opslaan (2)")).toBeDisabled();
  expect(screen.getByText(/Koppel een foto/)).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await user.clear(screen.getByLabelText("Gemeten waarde"));
  expect(button("Groen bevestigen en opslaan (1)")).toBeDisabled();
  expect(api.save).not.toHaveBeenCalled();
  const types = new Map([["a", "image/png"], ["b", "application/pdf"]]);
  const needsBoth = { ...blank, requires_document: true, requires_photo: true };
  expect(missingProposalInput({ ...needsBoth, evidence_attachment_ids: ["a"] }, types)).toBe("Koppel een document.");
  expect(missingProposalInput({ ...needsBoth, evidence_attachment_ids: ["b"] }, types)).toBe("Koppel een foto.");
  expect(missingProposalInput({ ...needsBoth, evidence_attachment_ids: ["a", "b"] }, types)).toBe("");
});

it("excludes persisted or ambiguous inspections, prior decisions, repairs and reopened welds", () => {
  for (const fields of [
    { persisted: true }, { revision: "old" }, { id: "saved" }, { history: [{}] },
    { findings: [{}] }, { repairs: [{}] }, { status: "in_control" }, { sections: [] },
    { inspected_at: "2026-12-29" }, { overall_result: "not_conform" },
  ]) expect(initialInspectionProposals({ ...draft(), ...fields } as EvidenceInspectionRun).size).toBe(0);
  for (const changes of [{ result: "conform" }, { status: "in_control" }, { comment: "Waarneming" }, { measured_value: 0 }]) {
    const run = normalizeInspectionPayload({ ...raw, checks: [{ ...blank, ...changes }] }, "p", "w")!;
    expect(initialInspectionProposals(run).size).toBe(0);
  }
  expect(isNewWeld({ status: "gerepareerd" })).toBe(false);
  expect(isNewWeld({ inspection_status: "in_control" })).toBe(false);
  expect(isNewWeld({ result: "conform" })).toBe(false);
  expect(isNewWeld(undefined)).toBe(false);
});

it("does not offer proposals to readers", async () => {
  api.writable = false;
  mount();
  await screen.findByText("Je bekijkt deze inspectie alleen-lezen.");
  expect(screen.queryByText(/Groen bevestigen en opslaan/)).toBeNull();
  expect(screen.queryAllByText(/Conform \(voorstel\)/)).toHaveLength(0);
});

it("removes proposals after a conflict even when the new server run is unavailable", async () => {
  api.read.mockResolvedValueOnce(draft()).mockRejectedValueOnce(new Error("offline"));
  api.save.mockRejectedValueOnce(new ApiError("conflict", 409));
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (3)" });
  await user.click(button("Groen bevestigen en opslaan (3)"));
  await screen.findByText(/Versieconflict/);
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  expect(api.list).not.toHaveBeenCalled();
  expect(screen.queryByText(/Groen bevestigen en opslaan/)).toBeNull();
});

it("uses only the exact live template version and an unambiguous original input type", async () => {
  const { liveTemplateSource, liveProposalTypes } = await import("@/features/welds/inspectionProposals");
  const source = { template_id: "template", template_version: 1, source_hash: "live-version" };
  const run = { ...draft(), template_version: 1, template_snapshot: source };
  const template = { id: "template", version: 1, items: [
    { code: "A", input_type: "measurement" }, { code: "B", input_type: "status" }, { code: "C" },
    { code: "D", input_type: "status" }, { code: "D", input_type: "measurement" },
  ] };
  const types = liveProposalTypes(run, { success: true, templates: [template] });
  expect(types.get("A")).toBe("measurement");
  expect(types.get("B")).toBe("status");
  expect(types.get("C")).toBeFalsy();
  expect(types.get("D")).toBeFalsy();
  for (const mismatch of [{ version: 2 }, { id: "other" }, { is_active: false }]) {
    expect(liveProposalTypes(run, { success: true, templates: [{ ...template, ...mismatch }] }).size).toBe(0);
  }
  const frozen = { ...run, template_snapshot: { ...source, project_snapshot_id: "snapshot" } };
  expect(liveTemplateSource(frozen)).toBeNull();
  expect(liveProposalTypes(frozen, { success: true, templates: [template] }).size).toBe(0);
});

it("checks legacy live inputs before group confirmation, leaving unmatched and unmeasured checks pending", async () => {
  const snapshot = { template_id: "template", template_version: 1, source_hash: "live-version" };
  api.read.mockResolvedValue({ ...draft(), template_version: 1, template_snapshot: snapshot });
  api.runtime.mockResolvedValue({ success: true, templates: [
    { id: "template", version: 1, items: [{ code: "A", input_type: "measurement" }, { code: "B", input_type: "status" }] },
  ] });
  const user = mount();
  await screen.findByRole("button", { name: "Groen bevestigen en opslaan (1)" });
  expect(api.runtime).toHaveBeenCalledExactlyOnceWith("/norms/runtime", { signal: expect.anything() });
  expect(button("Groen bevestigen en opslaan (1)")).toBeDisabled();
  expect(screen.getByText(/Vul de meetwaarde in/)).toBeVisible();
  await user.type(screen.getByLabelText("Gemeten waarde"), "2");
  expect(button("Groen bevestigen en opslaan (2)")).toBeDisabled();
  expect(screen.getByText(/Het invoertype is niet bevestigd/)).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  expect(api.save).not.toHaveBeenCalled();
});

it('keeps release, hold points and repair decisions outside a group confirmation', () => {
  const item = draft().results![0];
  for (const code of ['weld_released','open_nc_checked','hold_point_root_pass_released','repair_need_assessed','reinspection_after_repair','ndt_plan_approved']) {
    expect(missingProposalInput({ ...item, code }, new Map())).toBe('Beoordeel dit punt afzonderlijk.');
  }
});
