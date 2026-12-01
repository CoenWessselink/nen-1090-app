import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  selection: vi.fn(),
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => true }));
vi.mock("@/api/projects", () => ({
  createProject: api.create,
  updateProject: api.update,
  getProject: vi.fn(),
}));
vi.mock("@/api/norms", () => ({
  getProjectNormSelection: async () => null,
  getNormSystems: async () => [{ id: "eu", code: "EU", name: "EU" }],
  getNormProfiles: async () => [
    {
      id: "profile",
      code: "PROFILE",
      name: "Chosen profile",
      exc_class: "EXC3",
    },
  ],
  setProjectNormSelection: api.selection,
}));
vi.mock("@/hooks/useSettings", () => {
  const empty = () => ({ data: { items: [] }, refetch: vi.fn() });
  return {
    useInspectionTemplates: empty,
    useMaterials: empty,
    useWelders: empty,
    useWps: empty,
    useWeldCoordinators: empty,
  };
});
import { MobileProjectCreatePage } from "@/features/mobile/MobileProjectCreatePage";
it("finishes a failed norm selection on the already created project without creating another project", async () => {
  api.create.mockResolvedValue({ id: "created" });
  api.update.mockResolvedValue({ id: "created" });
  api.selection
    .mockRejectedValueOnce(
      new Error("Normkoppeling tijdelijk niet beschikbaar"),
    )
    .mockResolvedValueOnce({});
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/projecten/nieuw"]}>
        <Routes>
          <Route
            path="/projecten/nieuw"
            element={<MobileProjectCreatePage />}
          />
          <Route
            path="/projecten/:projectId/overzicht"
            element={<h1>Projectoverzicht geladen</h1>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await user.type(screen.getByLabelText("Projectnummer"), "P-123");
  await user.type(screen.getByLabelText("Projectnaam"), "Klantproject");
  await user.type(screen.getByLabelText("Opdrachtgever"), "Klant BV");
  await user.click(screen.getByRole("button", { name: "Verder" }));
  await screen.findByRole("option", { name: "PROFILE · Chosen profile" });
  await user.selectOptions(screen.getByLabelText("Normprofiel"), "profile");
  await user.click(screen.getByRole("button", { name: "Verder" }));
  await user.click(screen.getByRole("button", { name: "Project aanmaken" }));
  await screen.findByText("Normkoppeling tijdelijk niet beschikbaar");
  expect(api.create).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Opslaan afronden" }));
  await screen.findByRole("heading", { name: "Projectoverzicht geladen" });
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.update).toHaveBeenCalledWith(
    "created",
    expect.objectContaining({
      name: "Klantproject",
      status: "concept",
      execution_class: "EXC3",
    }),
  );
  expect(api.selection.mock.calls.map(([id]) => id)).toEqual([
    "created",
    "created",
  ]);
});
