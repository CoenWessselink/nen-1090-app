import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  upload: vi.fn(),
  writable: true,
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => api.writable }));
vi.mock("@/api/projects", () => ({
  getProject: async () => ({
    id: "p",
    name: "Testproject",
    execution_class: "EXC3",
    template_id: "chosen-template",
  }),
  getProjects: async () => ({ items: [] }),
}));
vi.mock("@/api/assemblies", () => ({ getAssemblies: async () => [] }));
vi.mock("@/api/welds", () => ({
  createWeld: api.create,
  updateWeld: api.update,
  uploadWeldPhoto: api.upload,
  deleteWeld: vi.fn(),
  getWeld: async () => ({
    id: "w",
    project_id: "p",
    weld_no: "LAS-01",
    wps: "WPS-A", material: "Material A", welders: "Welder A",
    execution_class: "EXC3",
    template_id: "chosen-template",
  }),
  getWeldAttachments: async () => [],
}));
vi.mock("@/hooks/useSettings", () => {
  const empty = () => ({ data: { items: [] }, refetch: vi.fn() });
  return {
    useProcesses: empty,
    useMaterials: empty,
    useWelders: empty,
    useWps: () => ({ data: { items: [{ id: "wp1", code: "WPS-A" }] } }),
    useWeldCoordinators: empty,
    useInspectionTemplates: () => ({
      data: {
        items: [
          { id: "default-other", name: "Other default", exc_class: "EXC3" },
          {
            id: "chosen-template",
            name: "Exact chosen template",
            exc_class: "EXC3",
          },
        ],
      },
      refetch: vi.fn(),
    }),
  };
});
import { WeldFormPage } from "@/features/welds/WeldFormPage";
import { MobileWeldCreatePage } from "@/features/mobile/MobileWeldCreatePage";
function CurrentLocation() {
  const location = useLocation();
  return (
    <output aria-label="Huidige route">
      {location.pathname}
      {location.search}
    </output>
  );
}
function mount(path = "/projecten/p/lassen/nieuw") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <CurrentLocation />
        <Routes>
          <Route path="/projecten/:projectId/lassen/:weldId/bewerken" element={<WeldFormPage edit />} />
          <Route
            path="/projecten/:projectId/lassen/nieuw"
            element={<MobileWeldCreatePage />}
          />
          <Route
            path="/projecten/:projectId/lassen"
            element={<h1>Lasoverzicht</h1>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  api.writable = true;
  api.create.mockReset().mockResolvedValue({ id: "w" });
  api.update.mockReset().mockResolvedValue({ id: "w" });
  api.upload.mockReset();
});
it("creates one uninspected weld, keeps its exact template, and retries only the failed photo on the same ID", async () => {
  api.upload
    .mockResolvedValueOnce({ id: "photo-a" })
    .mockRejectedValueOnce(new Error("Upload onderbroken"))
    .mockResolvedValueOnce({ id: "photo-b" });
  const user = userEvent.setup();
  mount();
  await screen.findByLabelText("Lasnummer *");
  await user.type(screen.getByLabelText("Lasnummer *"), "LAS-01");
  expect(screen.getByLabelText("Inspectietemplate")).toHaveValue(
    "chosen-template",
  );
  await user.upload(screen.getByLabelText(/Foto’s toevoegen/), [
    new File(["a"], "a.jpg", { type: "image/jpeg" }),
    new File(["b"], "b.jpg", { type: "image/jpeg" }),
  ]);
  await user.click(
    screen.getByRole("button", { name: "Opslaan", exact: true }),
  );
  await screen.findByRole("button", { name: "Opslaan en uploads hervatten" });
  await waitFor(() =>
    expect(screen.getByLabelText("Huidige route")).toHaveTextContent("?created=w"),
  );
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.create.mock.calls[0][1]).toMatchObject({
    status: "niet_gecontroleerd",
    template_id: "chosen-template",
    execution_class: "EXC3",
  });
  expect(api.create.mock.calls[0][1]).not.toHaveProperty("inspected_at");
  await user.click(
    screen.getByRole("button", { name: "Opslaan en uploads hervatten" }),
  );
  await screen.findByRole("heading", { name: "Lasoverzicht" });
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.update).toHaveBeenCalledTimes(1);
  expect(api.update.mock.calls[0].slice(0, 2)).toEqual(["p", "w"]);
  expect(
    api.upload.mock.calls.map(([project, weld, file]) => [
      project,
      weld,
      file.name,
    ]),
  ).toEqual([
    ["p", "w", "a.jpg"],
    ["p", "w", "b.jpg"],
    ["p", "w", "b.jpg"],
  ]);
});
it("resumes the saved weld from the recovery URL after a reload without creating another weld", async () => {
  const user = userEvent.setup();
  mount("/projecten/p/lassen/nieuw?created=w");
  expect(await screen.findByLabelText("Lasnummer *")).toHaveValue("LAS-01");
  await user.click(
    screen.getByRole("button", { name: "Opslaan", exact: true }),
  );
  await screen.findByRole("heading", { name: "Lasoverzicht" });
  expect(api.create).not.toHaveBeenCalled();
  expect(api.update).toHaveBeenCalledOnce();
  expect(api.update.mock.calls[0].slice(0, 2)).toEqual(["p", "w"]);
});
it("prevents creation in a read-only support workspace", async () => {
  api.writable = false;
  mount();
  await screen.findByRole("heading", { name: "Lasoverzicht" });
  expect(screen.queryByRole("button", { name: "Opslaan", exact: true })).not.toBeInTheDocument();
  expect(api.create).not.toHaveBeenCalled();
});

it("shows saved references on reopen and clears their labels and IDs only on explicit removal", async () => {
  const user = userEvent.setup();
  mount("/projecten/p/lassen/w/bewerken");
  const wps = await screen.findByLabelText("WPS");
  expect(wps).toHaveValue("wp1");
  expect(screen.getByLabelText("Materiaal")).toHaveDisplayValue(/Material A/);
  expect(screen.getByLabelText("Lasser")).toHaveDisplayValue(/Welder A/);
  for (const field of [wps, screen.getByLabelText("Materiaal"), screen.getByLabelText("Lasser")]) {
    await user.selectOptions(field, "");
  }
  await user.click(screen.getByRole("button", { name: "Opslaan", exact: true }));
  await screen.findByRole("heading", { name: "Lasoverzicht" });
  expect(api.update).toHaveBeenCalledWith("p", "w", expect.objectContaining({
    wps_id: null, wps: null, material_id: null, material: null,
    welder_id: null, welder_name: null, welders: null,
  }));
});
