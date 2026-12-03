import { act, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DossierReview } from "@/api/workflow";
import { setLanguage, type Language } from "@/i18n/language";
import contract from "../fixtures/dossier-review-language.json";

const api = vi.hoisted(() => ({ review: vi.fn(), remove: vi.fn() }));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => true }));
vi.mock("@/api/projects", () => ({
  getProject: async () => ({ id: "p", name: "Projectgegevens", client_name: "Materialen", code: "P1", execution_class: "EXC2", inspection_template_id: "template" }),
  getProjectAssemblies: async () => ({ items: [], total: 0 }),
  getProjectWelds: async () => ({ items: [], total: 0 }),
  deleteProject: api.remove,
}));
vi.mock("@/api/workflow", () => ({ getDossierReview: api.review }));
vi.mock("@/api/ceAggregateApi", () => ({ fetchCeAggregate: async () => ({
  project: { id: "p" }, revision: "v1", source_hash: "a".repeat(64),
  welds: [], inspections: [], attachments: [], materials: [], wps: [], welders: [],
}) }));
import { MobileProject360Page } from "@/features/mobile/MobileProject360Page";

const displayedCodes = ["NO_WELDS", "MISSING_MATERIALS", "MISSING_QUALIFICATIONS", "PROJECT_DOCUMENTS_MISSING"];
function reviewState(): DossierReview {
  const blockers = contract.blockers.filter(row => displayedCodes.includes(row.code)).map(({ code, section, message }) => ({
    code, section, message, entity_type: "project", entity_id: "p",
  }));
  return {
    project_id: "p", revision: "v1", source_hash: "a".repeat(64), status: "draft", blockers,
    requirements: contract.requirements.map(({ key, label }) => ({ key, label, satisfied: !blockers.some(row => row.section === key) })),
    latest_review: null, release: null, can_review: true, can_release: false,
  };
}

function mount(language: Language) {
  setLanguage(language, false);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[`/projecten/p/overzicht?lang=${language}`]}>
      <Routes><Route path="/projecten/:projectId/overzicht" element={<MobileProject360Page />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>);
}

beforeEach(() => { api.review.mockReset().mockResolvedValue(reviewState()); api.remove.mockReset(); });
afterEach(() => { act(() => setLanguage("nl", false)); });

it.each(["nl", "de", "en"] as const)("renders the actual review response in the %s project overview", async language => {
  const { container } = mount(language);
  await screen.findByRole("heading", { name: "P1 · Projectgegevens" });
  const list = within(container.querySelector(".wi-action-list") as HTMLElement);
  for (const row of contract.blockers.filter(row => displayedCodes.includes(row.code))) {
    const title = await list.findByText(row.expected[language]);
    const link = title.closest("a")!;
    const label = contract.requirements.find(requirement => requirement.key === row.section)!;
    expect(within(link).getByText(label.expected[language])).toBeVisible();
    expect(link).toHaveAttribute("href", row.code === "NO_WELDS" ? "/projecten/p/lassen" : "/projecten/p/documenten");
  }
  expect(api.remove).not.toHaveBeenCalled();
});

it("updates known overview messages on a language switch while preserving customer and unknown values", async () => {
  const state = reviewState();
  state.blockers = [
    state.blockers[0],
    { code: "OPEN_NONCONFORMITY", section: "findings", message: "Projectgegevens", entity_type: "finding" },
    { code: "CUSTOMER_RULE", section: "customer-section", message: "Er zijn geen lassen in dit dossier geregistreerd." },
  ];
  state.requirements.push({ key: "customer-section", label: "Materialen", satisfied: false });
  api.review.mockResolvedValue(state);
  const { container } = mount("de");
  const system = contract.blockers.find(row => row.code === "NO_WELDS")!;
  await screen.findByText(system.expected.de);
  const list = container.querySelector(".wi-action-list")!;
  const links = within(list as HTMLElement).getAllByRole("link");
  expect(links[1].querySelector("strong")).toHaveTextContent(/^Projectgegevens$/);
  expect(links[2].querySelector("strong")).toHaveTextContent(/^Er zijn geen lassen in dit dossier geregistreerd\.$/);
  expect(links[2].querySelector("small")).toHaveTextContent(/^Materialen$/);
  act(() => setLanguage("en", false));
  expect(within(list as HTMLElement).getByText(system.expected.en)).toBeVisible();
  expect(links[1].querySelector("strong")).toHaveTextContent(/^Projectgegevens$/);
  expect(links[2].querySelector("small")).toHaveTextContent(/^Materialen$/);
  expect(screen.getByRole("heading", { name: "P1 · Projectgegevens" })).toBeVisible();
  expect(api.review).toHaveBeenCalledTimes(1);
  expect(api.remove).not.toHaveBeenCalled();
});
