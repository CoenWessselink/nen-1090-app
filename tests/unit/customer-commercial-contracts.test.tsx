import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  checkoutPayload,
  billingQuoteSchema,
  getTenantBillingStatus,
} from "@/api/billing";
import { getTenantSubscription } from "@/api/superadminCommercialGovernance";
import { getBillingPaymentStatus } from "@/api/billing";
import { AddUserDialog } from "@/features/superadmin/customers/CustomerPanels";
import {
  addCustomerUser,
  sendCustomerInvitation,
  invitationDeliveryMessage,
  type CustomerDossier,
} from "@/api/superadminCustomers";
import BillingSuccessPage from "@/features/billing/BillingSuccessPage";
import { apiRequest } from "@/api/client";
import { legalFixture } from '../fixtures/legal';

vi.mock("@/api/client", () => ({
  apiRequest: vi.fn(),
  optionalRequest: vi.fn(),
  openProtectedFile: vi.fn(),
  ApiError: class extends Error {},
}));
vi.mock("@/api/superadminCustomers", async (original) => ({
  ...(await original<typeof import("@/api/superadminCustomers")>()),
  addCustomerUser: vi.fn(),
  sendCustomerInvitation: vi.fn(),
}));
vi.mock("@/api/billing", async (original) => ({
  ...(await original<typeof import("@/api/billing")>()),
  getBillingPaymentStatus: vi.fn(),
  getTenantBillingStatus: vi.fn(),
}));
const tenantId = "00000000-0000-4000-8000-000000000100";
const userId = "00000000-0000-4000-8000-000000000110";
const dossier = {
  ok: true,
  customer: { id: tenantId, name: "Testklant", revision: 4 },
  profile: {},
  users: [],
} as CustomerDossier;

afterEach(() => vi.clearAllMocks());

describe("Commercial confirmation contracts", () => {
  it("requires the explicit consents, the exact legal version and a reviewed total", () => {
    const body = {
      seats: 2,
      billing_cycle: "monthly" as const,
      expected_revision: 4,
      expected_total_cents: 2420,
      request_key: crypto.randomUUID(),
      accepted_terms: true,
      accepted_recurring_payment: true,
      accepted_business_order: true,
      accepted_legal_version: legalFixture().version!,
      accepted_legal_digest: legalFixture().manifest_sha256!,
    };
    expect(checkoutPayload(body)).toEqual({ ...body, language: 'nl' });
    expect(() =>
      checkoutPayload({
        ...body,
        accepted_terms: undefined as unknown as boolean,
      }),
    ).toThrow();
    expect(() =>
      checkoutPayload({ ...body, accepted_recurring_payment: false }),
    ).toThrow();
    expect(() =>
      checkoutPayload({
        ...body,
        expected_total_cents: undefined as unknown as number,
      }),
    ).toThrow();
  });
  it("rejects a quote whose totals or quantity do not reconcile", () => {
    const quote = {
      ok: true,
      seats: 2,
      billing_cycle: "monthly",
      plan_code: "professional",
      plan_name: "Professional",
      unit_amount_cents: 1000,
      subtotal_cents: 2000,
      vat_percent: 21,
      vat_cents: 420,
      total_cents: 2420,
      currency: "EUR",
      pricing_source: "tenant",
      revision: 4,
      legal: legalFixture(),
    };
    expect(billingQuoteSchema.safeParse(quote).success).toBe(true);
    expect(
      billingQuoteSchema.safeParse({ ...quote, total_cents: 2000 }).success,
    ).toBe(false);
    expect(billingQuoteSchema.safeParse({ ...quote, seats: 3 }).success).toBe(
      false,
    );
  });
  it("does not silently invent a missing subscription revision or use a legacy fallback", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({
      ok: true,
      subscription: {
        tenant_id: tenantId,
        status: "active",
        amount_cents: 1000,
      },
    });
    await expect(getTenantSubscription(tenantId)).rejects.toThrow("onvolledig");
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith(
      `/superadmin/commercial/tenants/${tenantId}/subscription`,
    );
  });
});

describe("Customer actions", () => {
  it("adds a user without sending an email unless separately selected", async () => {
    vi.mocked(addCustomerUser).mockResolvedValue({
      ok: true,
      user_id: userId,
      invitation_id: userId,
      existing_account: false,
      revision: 5,
    });
    const actor = userEvent.setup();
    const refresh = vi.fn();
    render(
      <AddUserDialog dossier={dossier} onClose={vi.fn()} onRefresh={refresh} />,
    );
    await actor.type(screen.getByLabelText("Naam"), "Nieuwe medewerker");
    await actor.type(screen.getByLabelText("E-mailadres"), "new@example.com");
    await actor.type(
      screen.getByLabelText("Reden"),
      "Toegang voor nieuw project",
    );
    await actor.click(
      screen.getByRole("button", { name: "Gebruiker toevoegen", exact: true }),
    );
    await screen.findByText(
      "Gebruiker toegevoegd. De uitnodiging is nog niet verstuurd.",
    );
    expect(sendCustomerInvitation).not.toHaveBeenCalled();
    expect(addCustomerUser).toHaveBeenCalledWith(
      tenantId,
      expect.objectContaining({
        role: "tenant_user",
        expected_revision: 4,
        reason: "Toegang voor nieuw project",
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it("preserves entered details when the API rejects a stale revision", async () => {
    vi.mocked(addCustomerUser).mockRejectedValueOnce(
      new Error("Dit bedrijf is intussen gewijzigd."),
    );
    const actor = userEvent.setup();
    render(
      <AddUserDialog dossier={dossier} onClose={vi.fn()} onRefresh={vi.fn()} />,
    );
    await actor.type(screen.getByLabelText("Naam"), "Behoud deze naam");
    await actor.type(screen.getByLabelText("E-mailadres"), "name@example.com");
    await actor.type(screen.getByLabelText("Reden"), "Nieuwe medewerker");
    await actor.click(
      screen.getByRole("button", { name: "Gebruiker toevoegen", exact: true }),
    );
    await screen.findByRole("alert");
    expect(screen.getByLabelText("Naam")).toHaveValue("Behoud deze naam");
    expect(screen.getByLabelText("Reden")).toHaveValue("Nieuwe medewerker");
    expect(sendCustomerInvitation).not.toHaveBeenCalled();
  });
  it("keeps a successfully added user visible when the separate invitation request fails", async () => {
    vi.mocked(addCustomerUser).mockResolvedValueOnce({
      ok: true, user_id: userId, invitation_id: userId, existing_account: false, revision: 5,
    });
    vi.mocked(sendCustomerInvitation).mockRejectedValueOnce(new Error("Mailverbinding onderbroken"));
    const refresh = vi.fn().mockResolvedValue(undefined);
    const actor = userEvent.setup();
    render(<AddUserDialog dossier={dossier} onClose={vi.fn()} onRefresh={refresh} />);
    await actor.type(screen.getByLabelText("Naam"), "Nieuwe medewerker");
    await actor.type(screen.getByLabelText("E-mailadres"), "new@example.com");
    await actor.type(screen.getByLabelText("Reden"), "Toegang na aanvraag");
    await actor.click(screen.getByRole("checkbox", { name: "Uitnodiging na toevoegen versturen" }));
    await actor.click(screen.getByRole("button", { name: "Gebruiker toevoegen", exact: true }));
    await screen.findByText("Gebruiker toegevoegd; verzending is niet bevestigd. Volg dit op in de gebruikerslijst.");
    expect(await screen.findByRole("alert")).toHaveTextContent("Mailverbinding onderbroken");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(addCustomerUser).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Gebruiker toevoegen", exact: true })).not.toBeInTheDocument();
  });
  it("distinguishes a superseded invitation from a provider failure or confirmed current delivery", () => {
    expect(invitationDeliveryMessage({ sent: false, superseded: true, message: "Een nieuwere uitnodiging is actief." })).toBe("Een nieuwere uitnodiging is actief.");
    expect(invitationDeliveryMessage({ sent: false, superseded: true })).toContain("intussen gewijzigd");
    expect(invitationDeliveryMessage({ sent: false })).toContain("niet bevestigd");
    expect(invitationDeliveryMessage({ sent: true })).toBe("Uitnodiging verstuurd.");
  });
  it("never treats an old active subscription as proof that a new payment succeeded", async () => {
    vi.mocked(getTenantBillingStatus).mockResolvedValue({
      tenant_status: "active",
    } as never);
    vi.mocked(getBillingPaymentStatus).mockResolvedValue({
      ok: true,
      payment_id: userId,
      status: "open",
      checkout_url: null,
      amount_cents: 1210,
      currency: "EUR",
      seats: 1,
      billing_cycle: "monthly",
      error_code: null,
      provider_subscription_ready: false,
    });
    const mounted = render(
      <MemoryRouter initialEntries={[`/billing/success?payment_id=${userId}`]}>
        <BillingSuccessPage />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(getBillingPaymentStatus).toHaveBeenCalledWith(userId),
    );
    expect(
      await screen.findByText(
        "We wachten op de bevestiging van de betaalprovider.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Betaling bevestigd" }),
    ).not.toBeInTheDocument();
    expect(getTenantBillingStatus).not.toHaveBeenCalled();
    mounted.unmount();
  });
});
