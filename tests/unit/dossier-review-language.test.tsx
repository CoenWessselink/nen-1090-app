import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DossierReview } from "@/api/workflow";
import { setLanguage, type Language } from "@/i18n/language";
import contract from "../fixtures/dossier-review-language.json";

const api = vi.hoisted(() => ({ read: vi.fn(), review: vi.fn() }));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => true }));
vi.mock("@/api/projects", () => ({ getProject: async () => ({ id: "p", name: "Projectgegevens" }) }));
vi.mock("@/api/workflow", () => ({
  getDossierReview: api.read,
  reviewDossier: api.review,
  releaseDossier: vi.fn(),
}));
vi.mock("@/api/ceAggregateApi", () => ({ fetchCeAggregate: async () => ({
  project: { id: "p" }, revision: "v1", source_hash: "a".repeat(64),
  welds: [], inspections: [], attachments: [], materials: [], wps: [], welders: [],
}) }));
import { MobileCeDossierPage } from "@/features/mobile/MobileCeDossierPage";
import { dossierBlockerMessage, dossierRequirementDetails, dossierRequirementLabel } from "@/features/ce-dossier/dossierReviewLanguage";

// Same response fields, section identities and generated messages as the API's
// _build_source. This initial dossier has no welds or linked evidence yet.
function initialReview(): DossierReview {
  const codes = new Set(["NO_WELDS", "MISSING_WPS", "MISSING_MATERIALS", "MISSING_QUALIFICATIONS", "PROJECT_DOCUMENTS_MISSING"]);
  const blockers = contract.blockers.filter(row => codes.has(row.code)).map(({ code, section, message }) => ({
    code, section, message, entity_type: "project", entity_id: "p",
  }));
  return {
    project_id: "p", revision: "v1", source_hash: "a".repeat(64), status: "draft", blockers,
    requirements: contract.requirements.map(({ key, label }) => {
      const issues = blockers.filter(row => row.section === key).map(row => row.message);
      const satisfied = key === "findings" ? contract.satisfied_findings_detail.message : contract.satisfied_detail.message;
      return { key, label, satisfied: !issues.length, details: issues.length ? issues : [satisfied] };
    }),
    latest_review: null, release: null, can_review: true, can_release: false,
  };
}

function mount(language: Language) {
  setLanguage(language, false);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[`/projecten/p/ce-v2?tab=review&lang=${language}`]}>
      <Routes><Route path="/projecten/:projectId/ce-v2" element={<MobileCeDossierPage />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>);
}

beforeEach(() => {
  api.read.mockReset().mockResolvedValue(initialReview());
  api.review.mockReset();
});
afterEach(() => { act(() => setLanguage("nl", false)); });

it.each(["nl", "de", "en"] as const)("renders API review labels and generated details in %s", async language => {
  const { container } = mount(language);
  await screen.findAllByRole("checkbox");
  const checklist = within(container.querySelector(".wi-report-checklist") as HTMLElement);
  for (const row of contract.requirements) expect(checklist.getByText(row.expected[language])).toBeVisible();
  for (const row of contract.blockers.filter(row => initialReview().blockers.some(blocker => blocker.code === row.code))) {
    expect(screen.getAllByText(row.expected[language])).toHaveLength(2);
  }
  expect(checklist.getByText(contract.satisfied_detail.expected[language])).toBeVisible();
  expect(checklist.getByText(contract.satisfied_findings_detail.expected[language])).toBeVisible();
});

it("preserves customer findings, actor names and review notes through a language switch", async () => {
  const state = initialReview();
  const note = "Projectgegevens"; // Deliberately identical to a translated system label.
  state.blockers.push({ code: "OPEN_NONCONFORMITY", section: "findings", message: note, entity_type: "finding", entity_id: "f" });
  state.requirements = state.requirements.map(row => row.key === "findings" ? { ...row, satisfied: false, details: [note] } : row);
  state.latest_review = { id: "r", decision: "changes_requested", reason: note, actor_name: note, revision: "v1" };
  api.read.mockResolvedValue(state);
  const user = userEvent.setup();
  const { container } = mount("de");
  await screen.findAllByRole("checkbox");
  const findingMessage = container.querySelector(".wi-report-blocker-list li:last-child p");
  expect(findingMessage).toHaveTextContent(/^Projectgegevens$/);
  expect(container.querySelector(".wi-report-check:last-child small")).toHaveTextContent(/^Projectgegevens$/);
  expect(container.querySelector(".wi-report-review-reason")).toHaveTextContent(/^Projectgegevens$/);
  expect(container.querySelector(".wi-report-paper-project")).toHaveTextContent(/^Projectgegevens$/);
  const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
  await user.type(textarea, "Er zijn geen lassen in dit dossier geregistreerd.");
  await user.click(screen.getAllByRole("checkbox")[0]);
  act(() => setLanguage("en", false));
  expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
  expect(textarea).toHaveValue("Er zijn geen lassen in dit dossier geregistreerd.");
  expect(findingMessage).toHaveTextContent(/^Projectgegevens$/);
  expect(container.querySelector(".wi-report-check:last-child small")).toHaveTextContent(/^Projectgegevens$/);
  expect(container.querySelector(".wi-report-review-reason")).toHaveTextContent(/^Projectgegevens$/);
  expect(api.review).not.toHaveBeenCalled();
});

it.each(contract.blockers)("translates the API $code template in all languages without changing embedded values", row => {
  for (const language of ["nl", "de", "en"] as const) {
    setLanguage(language, false);
    expect(dossierBlockerMessage(row)).toBe(row.expected[language]);
  }
});

it("translates multiple review details separately using matching section and blocker identity", () => {
  const rows = contract.blockers.filter(row => row.section === "inspections");
  const requirement = {
    key: "inspections", label: "Inspecties en controlebasis", satisfied: false,
    details: rows.map(row => row.message),
  };
  for (const language of ["nl", "de", "en"] as const) {
    setLanguage(language, false);
    expect(dossierRequirementDetails(requirement, rows)).toBe(rows.map(row => row.expected[language]).join(" · "));
  }
});

it("preserves unrecognized messages and customer data even when they match a translated phrase", () => {
  setLanguage("de", false);
  const system = contract.blockers.find(row => row.code === "NO_WELDS")!;
  expect(dossierBlockerMessage({ ...system, code: "OPEN_NONCONFORMITY" })).toBe(system.message);
  expect(dossierBlockerMessage({ ...system, code: "NEW_UNKNOWN_CODE" })).toBe(system.message);
  expect(dossierBlockerMessage({ ...system, code: "constructor" })).toBe(system.message);
  expect(dossierBlockerMessage({ ...system, message: "Projectgegevens" })).toBe("Projectgegevens");
  expect(dossierBlockerMessage({ ...system, message: system.message + "\n" })).toBe(system.message + "\n");
  expect(dossierRequirementLabel({ key: "customer-section", label: "Projectgegevens", satisfied: false })).toBe("Projectgegevens");
  expect(dossierRequirementLabel({ key: "project", label: "Materialen", satisfied: false })).toBe("Materialen");
  const requirement = { key: "findings", label: "Afwijkingen en herinspecties", satisfied: false, details: [system.message] };
  expect(dossierRequirementDetails(requirement, [system])).toBe(system.message);
  expect(dossierRequirementDetails({ ...requirement, key: "inspections" }, [])).toBe(system.message);
  expect(dossierRequirementDetails({ ...requirement, key: "customer-section" }, [{ ...system, section: "customer-section" }])).toBe(system.message);
});

it("handles an individual string detail, unknown detail objects and the supported legacy satisfied message", () => {
  setLanguage("en", false);
  const system = contract.blockers.find(row => row.code === "NO_WELDS")!;
  const requirement = { key: "inspections", label: "Inspecties en controlebasis", satisfied: false, details: system.message };
  expect(dossierRequirementDetails(requirement, [system])).toBe(system.expected.en);
  expect(dossierRequirementDetails({ ...requirement, details: { customer: system.message } }, [system])).toBe("");
  expect(dossierRequirementDetails({ ...requirement, details: [system.message, { customer: system.message }] }, [system])).toBe(system.expected.en);
  expect(dossierRequirementDetails({ ...requirement, satisfied: true, details: "Bronnen aanwezig; inhoudelijke beoordeling vereist." }, []))
    .toBe("Sources present; substantive assessment required.");
});

it("translates the current findings summary only for its satisfied system section", () => {
  const source = contract.satisfied_findings_detail.message;
  const requirement = { key: "findings", label: "Afwijkingen en herinspecties", satisfied: true, details: [source] };
  for (const language of ["nl", "de", "en"] as const) {
    setLanguage(language, false);
    expect(dossierRequirementDetails(requirement, [])).toBe(contract.satisfied_findings_detail.expected[language]);
    expect(dossierRequirementDetails({ ...requirement, key: "documents" }, [])).toBe(source);
    expect(dossierRequirementDetails({ ...requirement, satisfied: false }, [{ code: "OPEN_NONCONFORMITY", section: "findings", message: source }])).toBe(source);
  }
});

it.each([
  ["VT van las 1", "W1"],
  ["VT.01", "W1 van las 2"],
])("preserves an ambiguous criterion/weld boundary in %s / %s", (criterion, weld) => {
  const message = `Controle ${criterion} van las ${weld} mist een aantoonbare beoordeling.`;
  for (const language of ["nl", "de", "en"] as const) {
    setLanguage(language, false);
    expect(dossierBlockerMessage({ code: "CHECK_ATTRIBUTION_MISSING", section: "inspections", message })).toBe(message);
  }
});
