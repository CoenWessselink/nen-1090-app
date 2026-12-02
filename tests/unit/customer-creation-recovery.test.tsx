import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createCustomer, sendCustomerInvitation, type CustomerDossier } from "@/api/superadminCustomers";
import { CreateCustomerWizard } from "@/features/superadmin/customers/CustomersPage";

vi.mock("@/api/superadminCustomers", async (original) => ({
  ...(await original<typeof import("@/api/superadminCustomers")>()),
  createCustomer: vi.fn(),
  sendCustomerInvitation: vi.fn(),
}));
vi.mock("@/api/superadminCommercialGovernance", () => ({
  getPlans: async () => [{ code: "professional", name: "Professional", is_active: true }],
}));

it("keeps creation confirmed and refreshes the customer list when the separate invitation fails", async () => {
  const tenantId = "00000000-0000-4000-8000-000000000100";
  vi.mocked(createCustomer).mockResolvedValueOnce({
    ok: true,
    customer: { id: tenantId, name: "Nieuw bouwbedrijf", revision: 1 },
    users: [{ invitation_id: "00000000-0000-4000-8000-000000000110" }],
  } as CustomerDossier);
  vi.mocked(sendCustomerInvitation).mockRejectedValueOnce(new Error("Mailverbinding onderbroken"));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(cache, "invalidateQueries");
  const user = userEvent.setup();
  render(<QueryClientProvider client={cache}><MemoryRouter><CreateCustomerWizard onClose={vi.fn()} /></MemoryRouter></QueryClientProvider>);
  await user.type(screen.getByLabelText("Bedrijfsnaam"), "Nieuw bouwbedrijf");
  await user.type(screen.getByLabelText("Contactpersoon / eerste beheerder"), "Nieuwe beheerder");
  await user.type(screen.getByLabelText("E-mailadres beheerder"), "nieuw@example.com");
  await user.click(screen.getByRole("button", { name: "Verder" }));
  await user.selectOptions(await screen.findByLabelText("Abonnement"), "professional");
  await user.click(screen.getByRole("button", { name: "Verder" }));
  await user.type(screen.getByLabelText("Reden"), "Nieuwe klant volgens aanvraag");
  await user.click(screen.getByRole("checkbox", { name: /Na aanmaken de uitnodiging versturen/ }));
  await user.click(screen.getByRole("button", { name: "Klant aanmaken" }));
  await screen.findByText("Klant aangemaakt; verzending is niet bevestigd. Volg de uitnodiging op in het klantdossier.");
  expect(await screen.findByRole("alert")).toHaveTextContent("Mailverbinding onderbroken");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["customers"] });
  expect(createCustomer).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Klant aanmaken" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open klantdossier" })).toBeEnabled();
});
