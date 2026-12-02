import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const fixture = vi.hoisted(() => ({
  list: vi.fn(),
  writable: true,
  smallScreen: false,
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => fixture.writable }));
vi.mock("@/api/projects", () => ({
  getProjects: fixture.list,
  getProjectWelds: async () => ({ items: [], total: 0 }),
  deleteProject: vi.fn(),
}));
vi.mock("@/api/workflow", () => ({
  getDossierReview: async () => ({ status: "draft" }),
}));
import { MobileProjectsPage } from "@/features/mobile/MobileProjectsPage";

beforeEach(() => {
  fixture.writable = true;
  fixture.smallScreen = false;
  fixture.list.mockResolvedValue({
    items: [
      {
        id: "project-1",
        projectnummer: "P-101",
        name: "Staalbouw",
        client_name: "Opdrachtgever",
        execution_class: "EXC2",
        status: "concept",
      },
    ],
    total: 45,
    page: 1,
    limit: 20,
  });
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: fixture.smallScreen,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

function mount(path: string) {
  const router = createMemoryRouter(
    [
      { path: "/projecten", element: <MobileProjectsPage /> },
      {
        path: "/projecten/:projectId/overzicht",
        element: <h1>Projectoverzicht</h1>,
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 } },
        })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

it("retains the search, server status, page and return context when switching view and opening a project", async () => {
  const user = userEvent.setup();
  const router = mount(
    "/projecten?q=staal&status=niet_conform&page=2&view=table&keep=1",
  );
  await screen.findByRole("table", { name: "Projecten" });
  expect(fixture.list).toHaveBeenLastCalledWith({
    search: "staal",
    status: "niet_conform",
    page: 2,
    limit: 20,
  });
  await user.selectOptions(screen.getByLabelText("Weergave"), "cards");
  const params = new URLSearchParams(router.state.location.search);
  expect(Object.fromEntries(params)).toEqual({
    q: "staal",
    status: "niet_conform",
    page: "2",
    view: "cards",
    keep: "1",
  });
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  const cards = screen.getByRole("list", { name: "Projecten" });
  const returnTo =
    router.state.location.pathname + router.state.location.search;
  await user.click(
    within(cards).getByRole("link", { name: "P-101 · Staalbouw" }),
  );
  expect(router.state.location.pathname).toBe("/projecten/project-1/overzicht");
  expect(router.state.location.state).toEqual({ returnTo });
});

it("passes canonical status to the server and keeps all other filters across search and pagination", async () => {
  const user = userEvent.setup();
  const router = mount(
    "/projecten?q=staal&status=niet_conform&page=2&view=cards",
  );
  await screen.findByRole("list", { name: "Projecten" });
  await user.selectOptions(screen.getByLabelText("Status"), "in_controle");
  await waitFor(() =>
    expect(fixture.list).toHaveBeenLastCalledWith({
      search: "staal",
      status: "in_controle",
      page: 1,
      limit: 20,
    }),
  );
  expect(new URLSearchParams(router.state.location.search).get("view")).toBe(
    "cards",
  );
  expect(new URLSearchParams(router.state.location.search).has("page")).toBe(
    false,
  );
  await screen.findByRole("link", { name: "P-101 · Staalbouw" });
  await user.click(
    screen.getByRole("button", { name: "Volgende", exact: true }),
  );
  await waitFor(() =>
    expect(fixture.list).toHaveBeenLastCalledWith({
      search: "staal",
      status: "in_controle",
      page: 2,
      limit: 20,
    }),
  );
  expect(new URLSearchParams(router.state.location.search).get("status")).toBe(
    "in_controle",
  );
  await user.clear(screen.getByLabelText("Zoeken"));
  await user.type(screen.getByLabelText("Zoeken"), "nieuw");
  await waitFor(() =>
    expect(fixture.list).toHaveBeenLastCalledWith({
      search: "nieuw",
      status: "in_controle",
      page: 1,
      limit: 20,
    }),
  );
  expect(new URLSearchParams(router.state.location.search).get("view")).toBe(
    "cards",
  );
});

it("shows labeled mobile cards and preserves read-only access even with a desktop table preference", async () => {
  fixture.smallScreen = true;
  fixture.writable = false;
  mount("/projecten?view=table");
  const cards = await screen.findByRole("list", { name: "Projecten" });
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(
    within(cards).getByText("Inspecties", { exact: true }),
  ).toBeInTheDocument();
  expect(
    within(cards).getByText("Dossier", { exact: true }),
  ).toBeInTheDocument();
  expect(
    within(cards).getByText("EXC2 · Projectstatus: Concept"),
  ).toBeInTheDocument();
  expect(
    within(cards).getByRole("link", { name: "Lassen openen" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Nieuw project|Bewerk|Verwijder/ }),
  ).not.toBeInTheDocument();
});

it("clears an empty filtered result without losing the chosen view", async () => {
  fixture.list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
  const user = userEvent.setup();
  const router = mount("/projecten?q=nergens&status=conform&page=2&view=cards");
  await screen.findByText("Geen projecten voor deze filters.");
  await user.click(screen.getByRole("button", { name: "Filters wissen" }));
  expect(
    Object.fromEntries(new URLSearchParams(router.state.location.search)),
  ).toEqual({ view: "cards" });
  await waitFor(() =>
    expect(fixture.list).toHaveBeenLastCalledWith({
      search: "",
      status: undefined,
      page: 1,
      limit: 20,
    }),
  );
});
