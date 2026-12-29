import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSupportSessionStore } from "@/features/superadmin/customers/supportSessionStore";
import { MobileRapportagePage } from "@/features/mobile/MobileRapportagePage";

const api = vi.hoisted(() => ({
  projects: vi.fn(), reports: vi.fn(), file: vi.fn(), access: vi.fn(),
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: api.access }));
vi.mock("@/api/client", () => ({
  listRequest: api.projects, apiRequest: api.reports, downloadUrlAsObjectUrl: api.file,
  ApiError: class extends Error {},
}));

const first = { id: "p1", projectnummer: "WI-26129", name: "Montagehal" };
const second = { id: "p2", code: "E2E-001", name: "Werkplaats" };
const live = {
  id: "project-p1", type: "project_summary", project_id: first.id,
  project_name: first.name, projectnummer: first.projectnummer, status: "concept",
  created_at: "2026-12-29T10:00:00Z",
  summary: {
    inspections: { total: 3, assessed: 3, rejected: 0 },
    dossier: { status: "released", revision: "r1", review_is_current: true, blockers_count: 0 },
  },
  pdf_url: "/api/v1/projects/p1/exports/compliance/pdf?download=true",
};
const saved = {
  ...live, id: "export-job1", type: "pdf", file_name: "archief.pdf", language: "nl",
  status: "completed", report_status: "draft", revision: "r0",
  download_url: "/api/v1/exports/job1/download",
};

function mount() {
  const router = createMemoryRouter([
    { path: "/rapportage", element: <MobileRapportagePage /> },
    { path: "/projecten/:id/ce-v2", element: <h1>Dossier</h1> },
  ], { initialEntries: ["/rapportage"] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { router, user: userEvent.setup() };
}

beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.access.mockReturnValue(true);
  api.projects.mockResolvedValue({ items: [first, second] });
  api.reports.mockResolvedValue({ items: [live, saved] });
});
afterEach(() => useSupportSessionStore.getState().clear());

it("clears the old choice immediately and opens only the newly selected matching project", async () => {
  api.projects.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce({ items: [second] });
  const { user, router } = mount();
  await user.click(screen.getByRole("button", { name: "Projectrapport openen" }));
  const dialog = within(await screen.findByRole("dialog"));
  const open = dialog.getByRole("button", { name: "Rapportage openen" });
  await user.selectOptions(await dialog.findByRole("combobox"), "WI-26129 · Montagehal");
  expect(open).toBeEnabled();
  await user.type(dialog.getByLabelText("Project zoeken"), "E2E-001");
  expect(open).toBeDisabled();
  await user.click(open);
  expect(router.state.location.pathname).toBe("/rapportage");
  await dialog.findByRole("option", { name: "E2E-001 · Werkplaats" });
  expect(dialog.getByRole("combobox")).toHaveValue("");
  expect(open).toBeDisabled();
  await user.selectOptions(dialog.getByRole("combobox"), second.id);
  await user.click(open);
  expect(router.state.location.pathname).toBe("/projecten/p2/ce-v2");
});

it("never restores a stale choice after an empty search, fetch error or reopening", async () => {
  api.projects.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(new Error("Ophalen mislukt"));
  const { user } = mount();
  const opener = screen.getByRole("button", { name: "Projectrapport openen" });
  await user.click(opener);
  const dialog = within(await screen.findByRole("dialog"));
  await user.selectOptions(await dialog.findByRole("combobox"), first.id);
  const open = dialog.getByRole("button", { name: "Rapportage openen" });
  await user.type(dialog.getByLabelText("Project zoeken"), "leeg");
  await dialog.findByText("Geen projecten gevonden.");
  expect(open).toBeDisabled();
  await user.type(dialog.getByLabelText("Project zoeken"), "2");
  await dialog.findByRole("alert");
  expect(open).toBeDisabled();
  await user.keyboard("{Escape}");
  await user.click(opener);
  expect(await screen.findByRole("combobox")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Rapportage openen" })).toBeDisabled();
});

it("clears the choice when paging and does not fall back to a project on the previous page", async () => {
  api.projects.mockResolvedValueOnce({ items: [first], page: 1, total: 101, limit: 100 })
    .mockResolvedValueOnce({ items: [second], page: 2, total: 101, limit: 100 });
  const { user } = mount();
  await user.click(screen.getByRole("button", { name: "Projectrapport openen" }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.selectOptions(await dialog.findByRole("combobox"), first.id);
  const open = dialog.getByRole("button", { name: "Rapportage openen" });
  expect(open).toBeEnabled();
  await user.click(dialog.getByRole("button", { name: "Volgende" }));
  expect(open).toBeDisabled();
  await dialog.findByRole("option", { name: "E2E-001 · Werkplaats" });
  expect(open).toBeDisabled();
  expect(dialog.getByRole("combobox")).toHaveValue("");
  expect(api.projects.mock.calls[1][1].page).toBe(2);
});

it("keeps historical status separate from live review status and downloads only an archived file", async () => {
  api.file.mockRejectedValue(new Error("Download mislukt."));
  const { user } = mount();
  const current = within((await screen.findByText("Actueel dossier")).closest("tr")!);
  expect(current.getByText("Vrijgegeven")).toBeInTheDocument();
  expect(current.queryByRole("button", { name: "Opgeslagen bestand" })).toBeNull();
  const snapshot = within(screen.getByText("PDF-rapport").closest("tr")!);
  expect(snapshot.getByText("Momentopname · NL")).toBeInTheDocument();
  expect(snapshot.getByText("Export gereed")).toBeInTheDocument();
  expect(snapshot.getByText("Concept bij export")).toBeInTheDocument();
  expect(snapshot.queryByText("Vrijgegeven")).toBeNull();
  expect(snapshot.queryByText("Actueel voorbeeld")).toBeNull();
  await user.click(snapshot.getByRole("button", { name: "Opgeslagen bestand" }));
  expect(api.file).toHaveBeenCalledWith(saved.download_url);
  expect(await snapshot.findByRole("alert")).toHaveTextContent("Download mislukt.");
});

it("never treats legacy status as release or a failed job as a usable file", async () => {
  api.access.mockImplementation((key) => key === "projects.read");
  api.reports.mockResolvedValue({ items: [
    { ...live, status: "released", summary: undefined },
    { ...saved, revision: undefined, report_status: "released" },
    { ...saved, id: "export-unavailable", status: "failed" },
  ] });
  mount();
  await screen.findByText("Dossierstatus niet bevestigd");
  expect(screen.queryByText("Vrijgegeven")).toBeNull();
  expect(screen.getByText("Zie PDF voor de vrijgavestatus")).toBeInTheDocument();
  expect(screen.getByText("Export mislukt")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Opgeslagen bestand" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Projectrapport openen" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Beoordelen" })).toBeNull();
});

it("does not fetch reports or projects in support mode", () => {
  useSupportSessionStore.setState({ session: {
    id: "support", tenant_id: "tenant", tenant_name: "Test", mode: "read_only",
    expires_at: "2030-01-01T00:00:00Z",
  } });
  mount();
  expect(screen.getByText(/Rapportexports vallen buiten/)).toBeInTheDocument();
  expect(api.reports).not.toHaveBeenCalled();
  expect(api.projects).not.toHaveBeenCalled();
});
