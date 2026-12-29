import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => ({
  read: vi.fn(),
  review: vi.fn(),
  release: vi.fn(),
  aggregate: vi.fn(),
  download: vi.fn(),
  support: false,
  reviewer: true,
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: (name:string) => name !== "dossier.review" || api.reviewer }));
vi.mock("@/api/projects", () => ({
  getProject: async () => ({ id: "p", name: "Klantproject" }),
}));
vi.mock("@/api/ceAggregateApi", () => ({
  fetchCeAggregate: api.aggregate,
}));
vi.mock("@/api/client", async (original) => ({
  ...await original<typeof import("@/api/client")>(),
  downloadUrlAsBlob: api.download,
}));
vi.mock("@/features/mobile/WorkflowUI", async (original) => ({
  ...await original<typeof import("@/features/mobile/WorkflowUI")>(),
  useSupportReadScope: () => api.support,
}));
const aggregate = {
    project: { id: "p" },
    revision: "v1",
    source_hash: "a".repeat(64),
    welds: [],
    inspections: [],
    attachments: [],
    materials: [],
    wps: [],
    welders: [],
  };
vi.mock("@/api/workflow", () => ({
  getDossierReview: api.read,
  reviewDossier: api.review,
  releaseDossier: api.release,
}));
import { ApiError } from "@/api/client";
import { MobileCeDossierPage } from "@/features/mobile/MobileCeDossierPage";
import type { DossierReview } from "@/api/workflow";
const state: DossierReview = {
  project_id: "p",
  revision: "v1",
  source_hash: "a".repeat(64),
  status: "draft",
  blockers: [],
  requirements: [
    { key: "checks", label: "Controlepunten", satisfied: true },
    { key: "evidence", label: "Bewijsstukken", satisfied: true },
  ],
  latest_review: null,
  release: null,
  can_review: true,
  can_release: false,
};
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/projecten/p/ce-v2?tab=review"]}>
        <Routes>
          <Route
            path="/projecten/:projectId/ce-v2"
            element={<MobileCeDossierPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  api.read.mockReset().mockResolvedValue(state);
  api.review.mockReset();
  api.release.mockReset();
  api.aggregate.mockReset().mockResolvedValue(aggregate);
  api.download.mockReset();
  api.support = false;
  api.reviewer = true;
});
it("shows missing manufacturer and level with the correct recovery routes before approval", async () => {
  api.read.mockResolvedValue({
    ...state,
    report_basis: { manufacturer: "", acceptance_level: "" },
    blockers: [
      { code: "MANUFACTURER_MISSING", message: "Vul de fabrikant in bij de bedrijfsgegevens.", section: "project" },
      { code: "ACCEPTANCE_LEVEL_MISSING", message: "Leg het aanvaardingsniveau vast bij de projectuitgangspunten.", section: "project" },
    ],
  });
  const user = userEvent.setup();
  mount();
  await screen.findByRole("heading", { name: "Open dossierpunten" });
  expect(screen.getByText("Fabrikant")).toBeVisible();
  expect(screen.getByText("Aanvaardingsniveau")).toBeVisible();
  const links = screen.getAllByRole("link", { name: "Aanvullen" }).map(a => a.getAttribute("href"));
  expect(links).toContain("/settings-v2?tab=organisatie");
  expect(links).toContain("/projecten/p/bewerken?step=uitgangspunten");
  for (const box of screen.getAllByRole("checkbox")) await user.click(box);
  await user.type(screen.getByRole("textbox", { name: "Toelichting bij beoordeling" }), "Test");
  expect(screen.getByRole("button", { name: "Beoordeling goedkeuren" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Formeel vrijgeven" })).toBeDisabled();
});

it("requires review acknowledgements and a reason; completeness alone cannot release", async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  expect(
    screen.getByRole("button", { name: "Beoordeling goedkeuren" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Formeel vrijgeven" }),
  ).toBeDisabled();
  await user.type(
    screen.getByLabelText("Toelichting bij beoordeling"),
    "Onderbouwing gecontroleerd",
  );
  await user.click(screen.getByLabelText(/Controlepunten/));
  expect(
    screen.getByRole("button", { name: "Beoordeling goedkeuren" }),
  ).toBeDisabled();
  await user.click(screen.getByLabelText(/Bewijsstukken/));
  expect(
    screen.getByRole("button", { name: "Beoordeling goedkeuren" }),
  ).toBeEnabled();
  expect(api.release).not.toHaveBeenCalled();
});

it("keeps review and formal release as separate confirmed server transitions", async () => {
  const approved: DossierReview = {
    ...state,
    status: "approved",
    can_release: true,
    latest_review: { id: "review-1", decision: "approved", reason: "Onderbouwd", actor_id: "reviewer", actor_name: "Beoordelaar", revision: "v1" },
  };
  api.review.mockResolvedValue(approved);
  api.release.mockResolvedValue({ ...approved, status: "released", can_release: false, release: {
    id: "release-1", review_id: "review-1", actor_id: "releaser", actor_name: "Vrijgever", revision: "v1", source_hash: state.source_hash, released_at: "2026-12-03T19:00:00Z",
  } });
  const user = userEvent.setup();
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  await user.click(screen.getByLabelText(/Controlepunten/));
  await user.click(screen.getByLabelText(/Bewijsstukken/));
  await user.type(screen.getByLabelText("Toelichting bij beoordeling"), "Alle onderdelen beoordeeld");
  await user.click(screen.getByRole("button", { name: "Beoordeling goedkeuren" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Formeel vrijgeven" })).toBeEnabled());
  expect(api.release).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Formeel vrijgeven" }));
  expect(screen.getByRole("button", { name: "Vrijgave bevestigen" })).toBeDisabled();
  await user.type(screen.getByLabelText("Toelichting bij vrijgave"), "Vrijgave huidige versie");
  await user.click(screen.getByRole("button", { name: "Vrijgave bevestigen" }));
  await screen.findByRole("button", { name: "Vrijgave geregistreerd" });
  expect(api.release).toHaveBeenCalledWith("p", { expected_revision: "v1", review_id: "review-1", reason: "Vrijgave huidige versie" });
  expect(screen.getByRole("button", { name: "Definitief rapport downloaden" })).toBeEnabled();
  expect(api.download).not.toHaveBeenCalled();
});

it("blocks approval when the report and review describe different source snapshots", async () => {
  api.aggregate.mockResolvedValue({ ...aggregate, source_hash: "b".repeat(64) });
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  expect(screen.getByText("Actuele status niet bevestigd")).toBeVisible();
  expect(screen.getByLabelText(/Controlepunten/)).toBeDisabled();
  expect(screen.getByRole("button", { name: "Beoordeling goedkeuren" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Formeel vrijgeven" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Concept downloaden" })).not.toBeInTheDocument();
});

it("does not export or mutate during a read-only support session", async () => {
  api.support = true;
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  expect(api.aggregate).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/Controlepunten/)).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Beoordeling goedkeuren" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Formeel vrijgeven" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Concept downloaden" })).not.toBeInTheDocument();
  expect(api.download).not.toHaveBeenCalled();
});

it("rechecks the source before downloading and refuses a changed report", async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByRole("button", { name: "Concept downloaden" });
  api.read.mockResolvedValue({ ...state, revision: "v2", source_hash: "b".repeat(64) });
  await user.click(screen.getByRole("button", { name: "Concept downloaden" }));
  await screen.findByText("De rapportbron is gewijzigd. Controleer de actuele versie voordat je downloadt.");
  expect(api.download).not.toHaveBeenCalled();
});

it("refuses a generated PDF if the source changed while it was generated", async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByRole("button", { name: "Concept downloaden" });
  api.read.mockResolvedValueOnce(state).mockResolvedValueOnce({ ...state, revision: "v2", source_hash: "b".repeat(64) });
  api.download.mockResolvedValue({ blob: new Blob(["report"], { type: "application/pdf" }), filename: "Project-Klant-03-12-2026.pdf" });
  await user.click(screen.getByRole("button", { name: "Concept downloaden" }));
  await screen.findByText("De rapportbron is gewijzigd. Controleer de actuele versie voordat je downloadt.");
  expect(api.download).toHaveBeenCalledOnce();
});
it("keeps the reason on a version conflict and requires renewed acknowledgement", async () => {
  api.review.mockRejectedValue(new ApiError("De bronversie is gewijzigd", 409));
  const user = userEvent.setup();
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  await user.click(screen.getByLabelText(/Controlepunten/));
  await user.click(screen.getByLabelText(/Bewijsstukken/));
  await user.type(
    screen.getByLabelText("Toelichting bij beoordeling"),
    "Gecontroleerd door mij",
  );
  await user.click(
    screen.getByRole("button", { name: "Beoordeling goedkeuren" }),
  );
  await screen.findByText("De bronversie is gewijzigd");
  expect(api.review).toHaveBeenCalledWith("p", {
    expected_revision: "v1",
    decision: "approved",
    reason: "Gecontroleerd door mij",
    acknowledged_sections: ["checks", "evidence"],
  });
  expect(screen.getByLabelText("Toelichting bij beoordeling")).toHaveValue(
    "Gecontroleerd door mij",
  );
  expect(
    screen.getByRole("button", { name: "Beoordeling goedkeuren" }),
  ).toBeDisabled();
  api.read.mockResolvedValue({ ...state, revision: "v2" });
  await user.click(
    screen.getByRole("button", {
      name: "Actuele bron laden en opnieuw controleren",
    }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText(/Controlepunten/)).not.toBeChecked(),
  );
  expect(screen.getByLabelText("Toelichting bij beoordeling")).toHaveValue(
    "Gecontroleerd door mij",
  );
  expect(api.release).not.toHaveBeenCalled();
});


it("does not grant review or release merely for project edit access", async () => {
  api.reviewer = false;
  mount();
  await screen.findByRole("heading", { name: "Controle vóór vrijgave" });
  expect(screen.queryByRole("button", { name: "Beoordeling goedkeuren" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Formeel vrijgeven" })).toBeNull();
  expect(screen.queryByLabelText("Toelichting bij beoordeling")).toBeNull();
  expect(screen.getByRole("button", { name: "Concept downloaden" })).toBeEnabled();
});
