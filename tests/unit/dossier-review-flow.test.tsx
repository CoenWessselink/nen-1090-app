import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => ({
  read: vi.fn(),
  review: vi.fn(),
  release: vi.fn(),
}));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => true }));
vi.mock("@/api/projects", () => ({
  getProject: async () => ({ id: "p", name: "Klantproject" }),
}));
vi.mock("@/api/ceAggregateApi", () => ({
  fetchCeAggregate: async () => ({
    project: { id: "p" },
    welds: [],
    inspections: [],
    attachments: [],
    materials: [],
    wps: [],
    welders: [],
  }),
}));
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
