import { beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getCustomer, updateCustomerProfile, changeCustomerUser, type CustomerDossier } from "@/api/superadminCustomers";
import TenantProfilePage from "@/features/superadmin/TenantProfilePage";
import { compareProfile, mergeProfile, profileChanges } from "@/features/superadmin/customers/customerProfileModel";

vi.mock("@/api/superadminCustomers", async (original) => ({
  ...(await original<typeof import("@/api/superadminCustomers")>()),
  getCustomer: vi.fn(),
  updateCustomerProfile: vi.fn(),
  changeCustomerUser: vi.fn(),
}));

const tenantId = "00000000-0000-4000-8000-000000000100";
const dossier: CustomerDossier = {
  ok: true,
  customer: {
    id: tenantId, name: "Testklant", revision: 4, status: "active",
    access_mode: "full_access", plan_code: "professional", created_at: null,
    trial_ends_at: null, contact_person: "Beheerder", email: "admin@example.com",
    users_count: 1, active_users_count: 1, projects_count: 0,
    pending_invitations: 0, attention: [],
  },
  profile: {
    company_name: "Testklant", phone: "Oud telefoonnummer", city: "Borne",
    billing_email: "oud@example.com", wka_notes: "Bestaande notitie",
  },
  profile_conflicts: [],
  users: [],
};

beforeEach(() => {
  vi.mocked(getCustomer).mockReset().mockResolvedValue(dossier);
  vi.mocked(updateCustomerProfile).mockReset();
});

function renderDossier(tab = "company") {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: "/superadmin/tenant/:tenantId/profile", element: <TenantProfilePage /> },
    { path: "/superadmin/klanten", element: <h1>Klantenlijst</h1> },
  ], { initialEntries: [`/superadmin/tenant/${tenantId}/profile?tab=${tab}`] });
  render(<QueryClientProvider client={cache}><RouterProvider router={router} /></QueryClientProvider>);
  return { cache, router, user: userEvent.setup() };
}

it("keeps independent server edits and requires a choice for conflicting edits and intentional clearing", () => {
  const base = { name: "Klant", phone: "1", city: "Borne", notes: "Notitie" };
  const draft = { ...base, phone: "2", notes: "" };
  const server = { ...base, phone: "3", city: "Hengelo", country: "NL" };
  expect(profileChanges(base, draft)).toEqual({ phone: "2", notes: null });
  expect(compareProfile(base, draft, server).filter((entry) => entry.conflict).map((entry) => entry.field)).toEqual(["phone"]);
  expect(() => mergeProfile(base, draft, server, {})).toThrow("Kies voor ieder");
  expect(mergeProfile(base, draft, server, { phone: "local" })).toEqual({
    name: "Klant", phone: "2", city: "Hengelo", notes: null, country: "NL",
  });
  expect(mergeProfile(base, draft, server, { phone: "server" }).phone).toBe("3");
});

it("retries a rejected profile update without overwriting newer unrelated fields", async () => {
  const { user, cache } = renderDossier();
  const invalidate = vi.spyOn(cache, "invalidateQueries");
  await screen.findByDisplayValue("Oud telefoonnummer");
  await user.clear(screen.getByLabelText("Telefoon"));
  await user.type(screen.getByLabelText("Telefoon"), "Mijn telefoonnummer");
  await user.type(screen.getByLabelText("Reden"), "Contactgegevens bijgewerkt");
  vi.mocked(updateCustomerProfile).mockRejectedValueOnce(new Error("Deze klant is intussen gewijzigd."));
  await user.click(screen.getByRole("button", { name: "Gegevens opslaan" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("intussen gewijzigd");
  expect(updateCustomerProfile).toHaveBeenLastCalledWith(tenantId, { phone: "Mijn telefoonnummer" }, {
    expected_revision: 4, reason: "Contactgegevens bijgewerkt",
  }, false);

  const latest = {
    ...dossier, customer: { ...dossier.customer, revision: 5 },
    profile: { ...dossier.profile, phone: "Telefoon van collega", city: "Hengelo", billing_email: "nieuw@example.com" },
  };
  vi.mocked(getCustomer).mockResolvedValue(latest);
  await user.click(screen.getByRole("button", { name: "Actuele gegevens ophalen en vergelijken" }));
  await screen.findByRole("heading", { name: "Vergelijk vóór opnieuw opslaan" });
  expect(screen.getByRole("button", { name: "Vergelijking gecontroleerd" })).toBeDisabled();
  expect(screen.getByLabelText("Telefoon")).toBeDisabled();
  expect(screen.getByText("Hengelo")).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Te bewaren waarde voor Telefoon"), "local");
  await user.click(screen.getByRole("button", { name: "Vergelijking gecontroleerd" }));
  expect(screen.getByLabelText("Telefoon")).toHaveValue("Mijn telefoonnummer");
  expect(screen.getByLabelText("Plaats")).toHaveValue("Hengelo");
  expect(screen.getByLabelText("Factuuradres e-mail")).toHaveValue("nieuw@example.com");
  const saved = { ...latest, customer: { ...latest.customer, revision: 6 }, profile: { ...latest.profile, phone: "Mijn telefoonnummer" } };
  vi.mocked(updateCustomerProfile).mockResolvedValueOnce(saved);
  vi.mocked(getCustomer).mockRejectedValue(new Error("Vernieuwen tijdelijk niet mogelijk"));
  await user.click(screen.getByRole("button", { name: "Gegevens opslaan" }));
  await screen.findByText("Bedrijfsgegevens opgeslagen.");
  expect(updateCustomerProfile).toHaveBeenLastCalledWith(tenantId, { phone: "Mijn telefoonnummer" }, {
    expected_revision: 5, reason: "Contactgegevens bijgewerkt",
  }, false);
  await waitFor(() => expect(screen.getByRole("button", { name: "Gegevens opslaan" })).toBeDisabled());
  await user.clear(screen.getByLabelText("Telefoon"));
  await user.type(screen.getByLabelText("Telefoon"), "Tijdelijke nieuwe invoer");
  await user.click(screen.getByRole("button", { name: "Wijzigingen terugzetten" }));
  expect(screen.getByLabelText("Telefoon")).toHaveValue("Mijn telefoonnummer");
  expect(screen.getByLabelText("Plaats")).toHaveValue("Hengelo");
  await user.click(screen.getByRole("button", { name: "Gebruikers", exact: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Gebruikers" })).toBeInTheDocument();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["customer-mail", tenantId] });
});

it("protects unsaved values when switching dossier tabs, leaving, refreshing or receiving a background read failure", async () => {
  const { user, cache, router } = renderDossier();
  await screen.findByDisplayValue("Oud telefoonnummer");
  await user.clear(screen.getByLabelText("Telefoon"));
  await user.type(screen.getByLabelText("Telefoon"), "Bewaar mijn invoer");
  await user.click(screen.getByRole("button", { name: "Gebruikers", exact: true }));
  let dialog = await screen.findByRole("dialog", { name: "Niet-opgeslagen bedrijfsgegevens" });
  expect(router.state.location.search).toBe("?tab=company");
  await user.click(within(dialog).getByRole("button", { name: "Verder bewerken" }));
  expect(screen.getByLabelText("Telefoon")).toHaveValue("Bewaar mijn invoer");
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);

  vi.mocked(getCustomer).mockRejectedValue(new Error("Verbinding tijdelijk verbroken"));
  await act(async () => { await cache.invalidateQueries({ queryKey: ["customer", tenantId] }); });
  await screen.findByText("Verbinding tijdelijk verbroken");
  expect(screen.getByLabelText("Telefoon")).toHaveValue("Bewaar mijn invoer");
  await user.click(screen.getByRole("link", { name: "Terug naar klanten" }));
  dialog = await screen.findByRole("dialog", { name: "Niet-opgeslagen bedrijfsgegevens" });
  await user.click(within(dialog).getByRole("button", { name: "Verlaten zonder opslaan" }));
  await screen.findByRole("heading", { name: "Klantenlijst" });
  const after = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
  expect(updateCustomerProfile).not.toHaveBeenCalled();
});

it("discards only the confirmed customer's draft before opening another cached customer", async () => {
  const { user, cache, router } = renderDossier();
  await screen.findByDisplayValue("Oud telefoonnummer");
  const otherId = "00000000-0000-4000-8000-000000000200";
  const other = {
    ...dossier,
    customer: { ...dossier.customer, id: otherId, name: "Andere klant", revision: 8 },
    profile: { ...dossier.profile, company_name: "Andere klant", phone: "Ander telefoonnummer" },
  };
  cache.setQueryData(["customer", otherId], other);
  vi.mocked(getCustomer).mockImplementation(async (id) => id === otherId ? other : dossier);
  await user.clear(screen.getByLabelText("Telefoon"));
  await user.type(screen.getByLabelText("Telefoon"), "Invoer eerste klant");
  await act(async () => { await router.navigate(`/superadmin/tenant/${otherId}/profile?tab=company`); });
  const dialog = await screen.findByRole("dialog", { name: "Niet-opgeslagen bedrijfsgegevens" });
  await user.click(within(dialog).getByRole("button", { name: "Verlaten zonder opslaan" }));
  await screen.findByDisplayValue("Ander telefoonnummer");
  expect(screen.getByLabelText("Bedrijfsnaam")).toHaveValue("Andere klant");
  expect(screen.getByLabelText("Reden")).toHaveValue("");
  await user.type(screen.getByLabelText("Handelsnaam"), "Nieuwe naam tweede klant");
  await user.type(screen.getByLabelText("Reden"), "Alleen tweede klant wijzigen");
  vi.mocked(updateCustomerProfile).mockResolvedValue({ ...other, profile: { ...other.profile, trade_name: "Nieuwe naam tweede klant" } });
  await user.click(screen.getByRole("button", { name: "Gegevens opslaan" }));
  expect(updateCustomerProfile).toHaveBeenLastCalledWith(otherId, { trade_name: "Nieuwe naam tweede klant" }, {
    expected_revision: 8, reason: "Alleen tweede klant wijzigen",
  }, false);
});

it("does not relabel or submit an old customer's open user action for another cached customer", async () => {
  const sharedUser = {
    id: "00000000-0000-4000-8000-000000000110", name: "Gedeelde gebruiker",
    email: "shared@example.com", role: "tenant_admin", is_active: true,
    created_at: null, last_login_at: null, invitation_id: null,
    invitation_status: "not_required", invitation_sent_at: null,
    invitation_expires_at: null, invitation_error: null,
  };
  const first = { ...dossier, users: [sharedUser] };
  vi.mocked(getCustomer).mockResolvedValue(first);
  const { user, cache, router } = renderDossier("users");
  await screen.findByText("Gedeelde gebruiker");
  await user.click(screen.getByText("Acties", { exact: true }));
  await user.click(screen.getByRole("button", { name: "Rol wijzigen", exact: true }));
  await screen.findByRole("dialog", { name: "Rol wijzigen · Testklant" });
  const role = screen.getByRole("combobox", { name: /Nieuwe rol/ });
  expect(Array.from((role as HTMLSelectElement).options).map(item => item.value)).toEqual([
    "tenant_user","inspector","welding_coordinator","viewer","tenant_admin",
  ]);
  await user.selectOptions(role,"inspector");
  expect(screen.getByText(/zonder dossierbeoordeling/)).toBeVisible();
  await user.selectOptions(role,"welding_coordinator");
  expect(screen.getByText(/mag dossiers beoordelen/)).toBeVisible();
  await user.type(screen.getByLabelText("Reden"), "Reden voor eerste klant");
  const otherId = "00000000-0000-4000-8000-000000000200";
  const other = { ...first, customer: { ...first.customer, id: otherId, name: "Andere klant" } };
  cache.setQueryData(["customer", otherId], other);
  vi.mocked(getCustomer).mockImplementation(async (id) => id === otherId ? other : first);
  await act(async () => { await router.navigate(`/superadmin/tenant/${otherId}/profile?tab=users`); });
  await screen.findByRole("heading", { name: "Andere klant" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(changeCustomerUser).not.toHaveBeenCalled();
  await user.click(screen.getByText("Acties", { exact: true }));
  await user.click(screen.getByRole("button", { name: "Rol wijzigen", exact: true }));
  await screen.findByRole("dialog", { name: "Rol wijzigen · Andere klant" });
  expect(screen.getByLabelText("Reden")).toHaveValue("");
});
