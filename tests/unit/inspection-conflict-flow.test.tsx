import { expect, it, vi } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lazy } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { withRouteErrorBoundaries } from "@/app/router/RouteErrorBoundary";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock("@/hooks/useAccess", () => ({ useAccess: () => true }));
vi.mock("@/api/projects", () => ({
  getProject: async () => ({ id: "p", name: "Klantproject" }),
}));
vi.mock("@/api/welds", () => ({
  getWeld: async () => ({ id: "w", weld_no: "LAS-01" }),
  getWeldAttachments: async () => [],
  uploadWeldEvidence: vi.fn(),
}));
vi.mock("@/api/inspectionRuntime", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSafeWeldInspection: api.read,
  saveSafeWeldInspection: api.save,
}));
import { ApiError } from "@/api/client";
import { WeldInspectionDetailPage } from "@/features/welds/WeldInspectionDetailPage";
const original = {
  id: "i",
  persisted: true,
  revision: "r1",
  notes: "",
  sections: [
    {
      code: "VT",
      name: "Visueel",
      items: [
        {
          code: "A",
          criterion_key: "VT:A",
          label: "Lasoppervlak",
          result: "uninspected",
        },
      ],
    },
  ],
};
it("retains local evidence on 409, explicitly compares revisions, and blocks leaving unsaved edits", async () => {
  const loadList = vi.fn(async () => { throw new TypeError('Failed to fetch dynamically imported module: /assets/old-list.js'); });
  const MissingList = lazy(loadList);
  api.read
    .mockResolvedValueOnce(original)
    .mockResolvedValueOnce({
      ...original,
      revision: "r2",
      sections: [
        {
          code: "VT",
          name: "Visueel",
          items: [
            {
              code: "A",
              criterion_key: "VT:A",
              label: "Lasoppervlak",
              result: "not_conform",
              comment: "Collega zag een defect",
            },
          ],
        },
      ],
    });
  api.save.mockRejectedValue(new ApiError("Revision conflict", 409));
  const router = createMemoryRouter(
    withRouteErrorBoundaries([
      {
        path: "/projecten/:projectId/lassen/:weldId/inspectie",
        element: <WeldInspectionDetailPage />,
      },
      { path: "/projecten/:projectId/lassen", element: <MissingList /> },
    ]),
    { initialEntries: ["/projecten/p/lassen/w/inspectie"] },
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Lasoppervlak" });
  await user.click(
    screen.getByRole("button", { name: "Conform", exact: true }),
  );
  await user.type(
    screen.getByLabelText("Toelichting / afwijking"),
    "Mijn waarneming",
  );
  await user.click(screen.getByRole("button", { name: "Tussentijds opslaan" }));
  await screen.findByRole("heading", { name: "Wijzigingen vergelijken" });
  expect(screen.getByLabelText("Toelichting / afwijking")).toHaveValue(
    "Mijn waarneming",
  );
  expect(api.save.mock.calls[0][2].expected_revision).toBe("r1");
  expect(screen.getByText("Collega zag een defect")).toBeInTheDocument();
  await user.click(
    screen.getByLabelText("Lokale beoordeling Lasoppervlak behouden"),
  );
  await user.click(
    screen.getByRole("button", { name: "Vergelijking bevestigen" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Wijzigingen vergelijken" }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByLabelText("Toelichting / afwijking")).toHaveValue(
    "Mijn waarneming",
  );
  await user.click(screen.getByRole("button", { name: /Terug/ }));
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByText("Niet-opgeslagen inspectie"),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Annuleren" }));
  expect(screen.getByLabelText("Toelichting / afwijking")).toHaveValue(
    "Mijn waarneming",
  );
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(loadList).not.toHaveBeenCalled();
});
