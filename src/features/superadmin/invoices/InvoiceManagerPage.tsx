import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  listInvoices,
  saveInvoice,
  invoiceCSV,
  invoiceStatusLabel,
  paymentStatusLabel,
  type Invoice,
  type InvoiceInput,
} from "@/api/superadminInvoices";
import { getCustomer, listCustomers } from "@/api/superadminCustomers";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/modal/Modal";
import {
  Notice,
  ReasonField,
  State,
  date,
  money,
} from "../customers/customer-ui";

export function InvoiceTable({
  invoices,
  customerScoped = false,
}: {
  invoices: Invoice[];
  customerScoped?: boolean;
}) {
  return (
    <div className="customer-table-wrap">
      <table className="wi-table">
        <thead>
          <tr>
            <th>Factuur</th>
            {!customerScoped && <th>Klant</th>}
            <th>Datum / vervaldatum</th>
            <th>Totaal incl. btw</th>
            <th>Document</th>
            <th>Betaling</th>
            <th>Actie</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((item) => (
            <tr key={item.id}>
              <td>
                <Link
                  className="customer-link"
                  to={`/superadmin/invoices/${item.id}`}
                >
                  {item.number}
                </Link>
              </td>
              {!customerScoped && (
                <td>
                  <Link
                    to={`/superadmin/tenant/${item.tenant_id}/profile?tab=invoices`}
                  >
                    {item.tenant_name}
                  </Link>
                </td>
              )}
              <td>
                <span className="customer-name">
                  {date(item.issue_date)}
                  <small>Vervalt {date(item.due_date)}</small>
                </span>
              </td>
              <td>{money(item.total_cents, item.currency)}</td>
              <td>{invoiceStatusLabel(item.status)}</td>
              <td>
                <Badge
                  tone={
                    item.payment_status === "paid"
                      ? "success"
                      : item.payment_status === "open"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {paymentStatusLabel(item.payment_status)}
                </Badge>
              </td>
              <td>
                <Link
                  to={`/superadmin/invoices/${item.id}`}
                  className="customer-link"
                >
                  Bekijken
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {invoices.length === 0 && (
        <div className="customer-list-empty">
          Geen facturen gevonden in deze selectie.
        </div>
      )}
    </div>
  );
}

export function CustomerInvoices({
  tenantId,
  tenantName,
}: {
  tenantId: string;
  tenantName: string;
}) {
  return (
    <InvoiceWorkspace tenantId={tenantId} tenantName={tenantName} embedded />
  );
}
function InvoiceWorkspace({
  tenantId,
  tenantName,
  embedded = false,
}: {
  tenantId?: string;
  tenantName?: string;
  embedded?: boolean;
}) {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: ["invoices", tenantId || "all", search, status],
    queryFn: () => listInvoices({ tenant_id: tenantId, search, status }),
  });
  return (
    <>
      <div className="customer-panel-heading">
        <h2>
          {embedded ? `Facturen van ${tenantName}` : "Facturen en betalingen"}
        </h2>
        <Button onClick={() => setCreating(true)}>
          <Plus size={16} /> Factuur opstellen
        </Button>
      </div>
      <div className="customer-toolbar">
        <label className="wi-field">
          Zoeken
          <Input
            placeholder="Factuurnummer"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="wi-field">
          Documentstatus
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">Alle statussen</option>
            {["draft", "issued", "sent", "paid", "overdue", "credited"].map(
              (state) => (
                <option value={state} key={state}>
                  {invoiceStatusLabel(state)}
                </option>
              ),
            )}
          </select>
        </label>
        <Button
          variant="secondary"
          disabled={!query.data?.items.length}
          onClick={() => invoiceCSV(query.data!.items)}
        >
          Export selectie
        </Button>
      </div>
      <State
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {query.data && (
          <section className="wi-panel">
            <InvoiceTable
              invoices={query.data.items}
              customerScoped={!!tenantId}
            />
            <p className="customer-panel-body customer-subtle">
              {tenantId
                ? `Alleen ${tenantName || "de geselecteerde klant"}`
                : "Platformbreed overzicht"}{" "}
              · maximaal 250 meest recente facturen. Een documentstatus is geen
              betalingsbewijs.
            </p>
          </section>
        )}
      </State>
      {creating && (
        <InvoiceEditor
          tenantId={tenantId}
          tenantName={tenantName}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
export function InvoiceManagerPage() {
  const [params] = useSearchParams();
  const tenantId = params.get("tenant_id") || undefined;
  return (
    <main className="wi-page" data-page="invoices">
      <PageHeader
        title="Facturatie"
        description="Concept, uitgifte, verzending en betaling hebben ieder een eigen status."
      >
        <Link to="/superadmin/klanten" className="customer-link">
          Klanten
        </Link>
      </PageHeader>
      <InvoiceWorkspace tenantId={tenantId} />
    </main>
  );
}
export default InvoiceManagerPage;

const today = () => new Date().toISOString().slice(0, 10);
function initialInvoice(
  tenantId?: string,
  tenantName?: string,
  invoice?: Invoice,
): InvoiceInput {
  if (invoice)
    return {
      tenant_id: invoice.tenant_id,
      company_name: invoice.company_name,
      address: invoice.address || "",
      postcode: invoice.postcode || "",
      city: invoice.city || "",
      country: invoice.country || "",
      vat_number: invoice.vat_number || "",
      kvk: invoice.kvk || "",
      email: invoice.email,
      currency: invoice.currency,
      vat_percent: invoice.vat_percent ?? 0,
      issue_date: invoice.issue_date || "",
      due_date: invoice.due_date || "",
      notes: invoice.notes || "",
      lines: invoice.lines.map(
        ({ description, quantity, unit_price_cents }) => ({
          description,
          quantity,
          unit_price_cents,
        }),
      ),
      reason: "",
      expected_revision: invoice.revision,
    };
  return {
    tenant_id: tenantId || "",
    company_name: tenantName || "",
    address: "",
    postcode: "",
    city: "",
    country: "",
    vat_number: "",
    kvk: "",
    email: null,
    currency: "EUR",
    vat_percent: 21,
    issue_date: today(),
    due_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    notes: "",
    lines: [{ description: "", quantity: 1, unit_price_cents: 0 }],
    reason: "",
    request_key: crypto.randomUUID(),
  };
}
export function InvoiceEditor({
  tenantId,
  tenantName,
  invoice,
  onClose,
}: {
  tenantId?: string;
  tenantName?: string;
  invoice?: Invoice;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [form, setForm] = useState<InvoiceInput>(() =>
    initialInvoice(tenantId, tenantName, invoice),
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const customers = useQuery({
    queryKey: ["invoice-customer-options", query],
    queryFn: () => listCustomers({ q: query }),
    enabled: !invoice && !tenantId,
  });
  const set = <K extends keyof InvoiceInput>(key: K, value: InvoiceInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const subtotal = form.lines.reduce(
    (sum, line) => sum + Math.round(line.quantity * line.unit_price_cents),
    0,
  );
  const vat = Math.round((subtotal * form.vat_percent) / 100);
  async function copyProfile() {
    if (!form.tenant_id) return;
    setBusy(true);
    setError(null);
    try {
      const dossier = await getCustomer(form.tenant_id);
      setForm((current) => ({
        ...current,
        company_name: dossier.profile.company_name || dossier.customer.name,
        address: dossier.profile.address_line_1 || "",
        postcode: dossier.profile.postal_code || "",
        city: dossier.profile.city || "",
        country: dossier.profile.country || "",
        email: dossier.profile.billing_email || dossier.customer.email,
        vat_number: dossier.profile.vat_number || "",
        kvk: dossier.profile.chamber_of_commerce || "",
      }));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveInvoice(form, invoice?.id);
      await cache.invalidateQueries({ queryKey: ["invoices"] });
      await cache.invalidateQueries({ queryKey: ["invoice", saved.id] });
      navigate(`/superadmin/invoices/${saved.id}`);
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={
        invoice
          ? `Conceptfactuur ${invoice.number} bewerken`
          : "Factuur opstellen"
      }
      size="large"
    >
      <form onSubmit={(event) => void submit(event)}>
        <Notice error={error} />
        <div className="wi-grid-2">
          <div>
            <div className="customer-form-grid">
              {!invoice && !tenantId && (
                <>
                  <label className="wi-field full">
                    Klant zoeken
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Bedrijfsnaam"
                    />
                  </label>
                  <label className="wi-field full">
                    Klant
                    <select
                      required
                      value={form.tenant_id}
                      onChange={(event) => {
                        const customer = customers.data?.items.find(
                          (item) => item.id === event.target.value,
                        );
                        setForm({
                          ...form,
                          tenant_id: event.target.value,
                          company_name: customer?.name || "",
                        });
                      }}
                    >
                      <option value="">Kies een klant</option>
                      {customers.data?.items.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name}
                        </option>
                      ))}
                    </select>
                    {customers.error && (
                      <small className="customer-field-error">
                        Klanten konden niet worden geladen.
                      </small>
                    )}
                  </label>
                </>
              )}
              <label className="wi-field full">
                Bedrijfsnaam
                <Input
                  required
                  value={form.company_name}
                  onChange={(event) => set("company_name", event.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                disabled={busy || !form.tenant_id}
                onClick={() => void copyProfile()}
              >
                Klantgegevens overnemen
              </Button>
              <span />
              {(
                [
                  ["address", "Adres"],
                  ["postcode", "Postcode"],
                  ["city", "Plaats"],
                  ["country", "Land"],
                  ["email", "E-mailadres ontvanger"],
                  ["vat_number", "Btw-nummer"],
                  ["kvk", "KvK-nummer"],
                ] as const
              ).map(([key, label]) => (
                <label className="wi-field" key={key}>
                  {label}
                  <Input
                    type={key === "email" ? "email" : "text"}
                    value={form[key] || ""}
                    onChange={(event) =>
                      set(
                        key,
                        event.target.value || (key === "email" ? null : ""),
                      )
                    }
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="customer-form-grid">
              <label className="wi-field">
                Factuurdatum
                <Input
                  type="date"
                  required
                  value={form.issue_date}
                  onChange={(event) => set("issue_date", event.target.value)}
                />
              </label>
              <label className="wi-field">
                Vervaldatum
                <Input
                  type="date"
                  required
                  min={form.issue_date}
                  value={form.due_date}
                  onChange={(event) => set("due_date", event.target.value)}
                />
              </label>
              <label className="wi-field">
                Valuta
                <Input
                  required
                  pattern="[A-Z]{3}"
                  maxLength={3}
                  value={form.currency}
                  onChange={(event) =>
                    set("currency", event.target.value.toUpperCase())
                  }
                />
              </label>
              <label className="wi-field">
                Btw-percentage
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  required
                  value={form.vat_percent}
                  onChange={(event) =>
                    set("vat_percent", Number(event.target.value))
                  }
                />
              </label>
            </div>
            <dl className="customer-summary">
              <div>
                <dt>Subtotaal</dt>
                <dd>
                  {money(
                    subtotal,
                    form.currency.length === 3 ? form.currency : "EUR",
                  )}
                </dd>
              </div>
              <div>
                <dt>Btw</dt>
                <dd>
                  {money(
                    vat,
                    form.currency.length === 3 ? form.currency : "EUR",
                  )}
                </dd>
              </div>
              <div>
                <dt>Totaal</dt>
                <dd className="customer-billing-total">
                  {money(
                    subtotal + vat,
                    form.currency.length === 3 ? form.currency : "EUR",
                  )}
                </dd>
              </div>
            </dl>
            <p className="customer-subtle">
              Controleberekening. De server berekent en bewaart de definitieve
              bedragen. Opslaan maakt een concept en verstuurt geen factuur.
            </p>
          </div>
        </div>
        <h3>Factuurregels</h3>
        <div className="customer-table-wrap">
          <table className="wi-table customer-invoice-lines">
            <thead>
              <tr>
                <th>Omschrijving</th>
                <th>Aantal</th>
                <th>Prijs excl. btw</th>
                <th>Regeltotaal</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {form.lines.map((line, index) => (
                <tr key={index}>
                  <td>
                    <Input
                      className="invoice-description"
                      required
                      aria-label={`Omschrijving regel ${index + 1}`}
                      value={line.description}
                      onChange={(event) =>
                        set(
                          "lines",
                          form.lines.map((item, at) =>
                            at === index
                              ? { ...item, description: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>
                  <td>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      aria-label={`Aantal regel ${index + 1}`}
                      value={line.quantity}
                      onChange={(event) =>
                        set(
                          "lines",
                          form.lines.map((item, at) =>
                            at === index
                              ? {
                                  ...item,
                                  quantity: Number(event.target.value),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>
                  <td>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      aria-label={`Prijs regel ${index + 1}`}
                      value={line.unit_price_cents / 100}
                      onChange={(event) =>
                        set(
                          "lines",
                          form.lines.map((item, at) =>
                            at === index
                              ? {
                                  ...item,
                                  unit_price_cents: Math.round(
                                    Number(event.target.value) * 100,
                                  ),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </td>
                  <td>
                    {money(
                      Math.round(line.quantity * line.unit_price_cents),
                      form.currency.length === 3 ? form.currency : "EUR",
                    )}
                  </td>
                  <td>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Regel ${index + 1} verwijderen`}
                      disabled={form.lines.length === 1}
                      onClick={() =>
                        set(
                          "lines",
                          form.lines.filter((_, at) => at !== index),
                        )
                      }
                    >
                      <Trash2 size={16} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            set("lines", [
              ...form.lines,
              { description: "", quantity: 1, unit_price_cents: 0 },
            ])
          }
        >
          Regel toevoegen
        </Button>
        <label className="wi-field">
          Opmerkingen
          <textarea
            value={form.notes}
            onChange={(event) => set("notes", event.target.value)}
            rows={2}
          />
        </label>
        <ReasonField
          value={form.reason}
          onChange={(value) => set("reason", value)}
        />
        <div className="customer-actions">
          <Button
            variant="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Annuleren
          </Button>
          <Button
            type="submit"
            disabled={busy || !form.tenant_id || form.reason.trim().length < 3}
          >
            {busy ? "Opslaan…" : "Concept opslaan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
