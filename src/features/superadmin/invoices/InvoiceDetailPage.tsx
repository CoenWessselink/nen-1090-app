import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getInvoice,
  invoiceAction,
  invoiceStatusLabel,
  paymentStatusLabel,
} from "@/api/superadminInvoices";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/modal/Modal";
import {
  Metric,
  Notice,
  ReasonField,
  State,
  date,
  money,
} from "../customers/customer-ui";
import { InvoiceEditor } from "./InvoiceManagerPage";

export default function InvoiceDetailPage() {
  const { invoiceId = "" } = useParams();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const result = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: () => getInvoice(invoiceId),
    enabled: !!invoiceId,
  });
  const [editing, setEditing] = useState(false);
  const [action, setAction] = useState<
    "issue" | "send" | "credit" | "delete" | null
  >(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const invoice = result.data;
  function open(next: typeof action) {
    setAction(next);
    setReason("");
    setError(null);
  }
  async function run() {
    if (!invoice || !action || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await invoiceAction(invoice, action, reason);
      setAction(null);
      setMessage(
        action === "send"
          ? response.sent
            ? "Verzending bevestigd door de maildienst."
            : "Verzending niet bevestigd. Controleer de mailstatus voordat je opnieuw verstuurt."
          : action === "credit"
            ? "Creditfactuur aangemaakt. Er is geen terugbetaling uitgevoerd."
            : "Wijziging opgeslagen en geregistreerd.",
      );
      await cache.invalidateQueries({ queryKey: ["invoices"] });
      await result.refetch();
      if (action === "delete") navigate("/superadmin/invoices");
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="wi-page" data-page="invoice-detail">
      <Link className="customer-link" to="/superadmin/invoices">
        Terug naar facturen
      </Link>
      <State
        loading={result.isPending}
        error={result.error}
        onRetry={() => void result.refetch()}
      >
        {invoice && (
          <>
            <div className="customer-heading">
              <div>
                <h1>{invoice.number}</h1>
                <p>
                  <Link
                    to={`/superadmin/tenant/${invoice.tenant_id}/profile?tab=invoices`}
                  >
                    {invoice.tenant_name}
                  </Link>{" "}
                  · {date(invoice.issue_date)}
                </p>
              </div>
              <Link
                className="btn btn-primary"
                to={`/superadmin/invoices/${invoice.id}/pdf`}
              >
                PDF bekijken
              </Link>
            </div>
            <Notice message={message} />
            <div className="wi-grid-3">
              <Metric
                label="Factuur"
                value={invoiceStatusLabel(invoice.status)}
                note={
                  invoice.status === "draft"
                    ? "Nog niet uitgegeven"
                    : "Opgeslagen document"
                }
              />
              <Metric
                label="Betaling"
                value={paymentStatusLabel(invoice.payment_status)}
                note={
                  invoice.paid_at
                    ? `Bevestigd ${date(invoice.paid_at, true)}`
                    : "Geen betalingsbevestiging geregistreerd"
                }
              />
              <Metric
                label="Bedrag"
                value={money(invoice.total_cents, invoice.currency)}
                note="Contractregels inclusief btw"
              />
            </div>
            <section className="wi-panel customer-panel-body">
              <h2>Factuurregels</h2>
              <div className="customer-table-wrap">
                <table className="wi-table">
                  <thead>
                    <tr>
                      <th>Omschrijving</th>
                      <th>Aantal</th>
                      <th>Prijs excl. btw</th>
                      <th>Totaal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.lines.map((line, index) => (
                      <tr key={index}>
                        <td>{line.description}</td>
                        <td>{line.quantity}</td>
                        <td>
                          {money(line.unit_price_cents, invoice.currency)}
                        </td>
                        <td>{money(line.total_cents, invoice.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="customer-summary">
                <div>
                  <dt>Subtotaal</dt>
                  <dd>{money(invoice.subtotal_cents, invoice.currency)}</dd>
                </div>
                <div>
                  <dt>Btw</dt>
                  <dd>{money(invoice.vat_cents, invoice.currency)}</dd>
                </div>
                <div>
                  <dt>Vervaldatum</dt>
                  <dd>{date(invoice.due_date)}</dd>
                </div>
                <div>
                  <dt>Ontvanger</dt>
                  <dd>{invoice.email || "Niet vastgelegd"}</dd>
                </div>
                <div>
                  <dt>Verzending</dt>
                  <dd>
                    {{
                      sent: "Verstuurd",
                      not_sent: "Nog niet verstuurd",
                      failed: "Mislukt",
                      sending: "In behandeling",
                    }[invoice.send_status] || invoice.send_status}
                    {invoice.sent_at && ` · ${date(invoice.sent_at, true)}`}
                  </dd>
                </div>
              </dl>
              {invoice.credit_invoice_id && (
                <Link
                  className="customer-link"
                  to={`/superadmin/invoices/${invoice.credit_invoice_id}`}
                >
                  Gekoppelde creditfactuur
                </Link>
              )}
              {invoice.source_invoice_id && (
                <Link
                  className="customer-link"
                  to={`/superadmin/invoices/${invoice.source_invoice_id}`}
                >
                  Oorspronkelijke factuur
                </Link>
              )}
              <div className="customer-actions">
                {invoice.status === "draft" ? (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => setEditing(true)}
                    >
                      Concept bewerken
                    </Button>
                    <Button variant="danger" onClick={() => open("delete")}>
                      Concept verwijderen
                    </Button>
                    <Button onClick={() => open("issue")}>
                      Factuur uitgeven
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      disabled={
                        !invoice.email || invoice.send_status === "sending"
                      }
                      onClick={() => open("send")}
                    >
                      Factuur versturen
                    </Button>
                    {!["credited", "cancelled"].includes(invoice.status) &&
                      !invoice.source_invoice_id && (
                        <Button variant="danger" onClick={() => open("credit")}>
                          Crediteren
                        </Button>
                      )}
                  </>
                )}
              </div>
            </section>
            {editing && (
              <InvoiceEditor
                invoice={invoice}
                onClose={() => setEditing(false)}
              />
            )}
            <Modal
              open={!!action}
              onClose={() => {
                if (!busy) setAction(null);
              }}
              title={`${action === "issue" ? "Factuur uitgeven" : action === "send" ? "Factuur versturen" : action === "credit" ? "Factuur crediteren" : "Concept verwijderen"} · ${invoice.tenant_name}`}
            >
              <Notice error={error} />
              <h3>
                {invoice.number} ·{" "}
                {money(invoice.total_cents, invoice.currency)}
              </h3>
              <p>
                {action === "issue"
                  ? "Controleer de klant, datums, regels en totalen. Na uitgifte kan deze factuur niet meer als concept worden bewerkt."
                  : action === "send"
                    ? `Versturen naar ${invoice.email}. Alleen een bevestigde maildienstrespons wordt als verzonden geregistreerd.`
                    : action === "credit"
                      ? "Er wordt een volledige administratieve creditfactuur gemaakt en aan deze factuur gekoppeld. Deze actie betaalt geen geld terug."
                      : "Alleen dit concept wordt verwijderd. De actie blijft in de historie staan."}
              </p>
              <ReasonField value={reason} onChange={setReason} />
              <div className="customer-actions">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setAction(null)}
                >
                  Annuleren
                </Button>
                <Button
                  variant={
                    action === "credit" || action === "delete"
                      ? "danger"
                      : "primary"
                  }
                  disabled={busy || reason.trim().length < 3}
                  onClick={() => void run()}
                >
                  {busy ? "Verwerken…" : "Bevestigen"}
                </Button>
              </div>
            </Modal>
          </>
        )}
      </State>
    </main>
  );
}
