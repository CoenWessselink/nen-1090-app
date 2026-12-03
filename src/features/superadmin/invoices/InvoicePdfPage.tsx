import { t, useLanguage } from '@/i18n';
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  getInvoice,
  invoiceStatusLabel,
  paymentStatusLabel,
} from "@/api/superadminInvoices";
import { Button } from "@/components/ui/Button";
import { State, date, money } from "../customers/customer-ui";
import "./invoice-pdf.css";

export function InvoicePdfPage() {
  useLanguage();
  const { invoiceId = "" } = useParams();
  const result = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: () => getInvoice(invoiceId),
    enabled: !!invoiceId,
  });
  const invoice = result.data;
  return (
    <main className="inv-pdf-wrap">
      <div className="inv-print-controls">
        <Link
          className="btn btn-secondary"
          to={`/superadmin/invoices/${invoiceId}`}
        >{t("Terug naar factuur")}</Link>
        <Button disabled={!invoice} onClick={() => window.print()}>{t("Afdrukken / PDF opslaan")}</Button>
      </div>
      <State
        loading={result.isPending}
        error={result.error}
        onRetry={() => void result.refetch()}
      >
        {invoice && (
          <article className="inv-pdf-page">
            <header className="inv-header">
              <div className="inv-brand">
                <strong>
                  {invoice.seller.name || t("Leveranciersnaam nog niet ingesteld")}
                </strong>
              </div>
              <div className="inv-doc-title">
                <h1>
                  {invoice.source_invoice_id
                    ? t("Creditfactuur")
                    : invoice.status === "draft"
                      ? t("Conceptfactuur")
                      : t("Factuur")}
                </h1>
                <span>{invoiceStatusLabel(invoice.status)}</span>
              </div>
            </header>
            <div className="inv-meta-grid">
              <div>
                <h3>{t("Factuurnummer")}</h3>
                <strong>{invoice.number}</strong>
              </div>
              <div>
                <h3>{t("Factuurdatum")}</h3>
                <strong>{date(invoice.issue_date)}</strong>
              </div>
              <div>
                <h3>{t("Vervaldatum")}</h3>
                <strong>{date(invoice.due_date)}</strong>
              </div>
              <div>
                <h3>{t("Valuta")}</h3>
                <strong>{invoice.currency}</strong>
              </div>
            </div>
            <div className="inv-addresses">
              <section>
                <h3>{t("Van")}</h3>
                <strong>{invoice.seller.name || t("Niet vastgelegd")}</strong>
                <p>{invoice.seller.address || t("Adres niet vastgelegd")}</p>
                <p>{t("Btw: ")}{invoice.seller.vat_number || t("Niet vastgelegd")}
                  <br />{t("KvK: ")}{invoice.seller.kvk || t("Niet vastgelegd")}
                </p>
                {invoice.seller.email && <p>{invoice.seller.email}</p>}
              </section>
              <section>
                <h3>{t("Aan")}</h3>
                <strong>{invoice.company_name}</strong>
                <p>
                  {invoice.address || t("Adres niet vastgelegd")}
                  <br />
                  {invoice.postcode} {invoice.city}
                  <br />
                  {invoice.country}
                </p>
                {invoice.vat_number && <p>{t("Btw: ")}{invoice.vat_number}</p>}
                {invoice.email && <p>{invoice.email}</p>}
              </section>
            </div>
            <table className="inv-table">
              <thead>
                <tr>
                  <th>{t("Omschrijving")}</th>
                  <th>{t("Aantal")}</th>
                  <th>{t("Prijs excl. btw")}</th>
                  <th>{t("Totaal")}</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line, index) => (
                  <tr key={index}>
                    <td>{line.description}</td>
                    <td>{line.quantity}</td>
                    <td>{money(line.unit_price_cents, invoice.currency)}</td>
                    <td>{money(line.total_cents, invoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="inv-totals">
              <div>
                <span>{t("Subtotaal")}</span>
                <strong>
                  {money(invoice.subtotal_cents, invoice.currency)}
                </strong>
              </div>
              <div>
                <span>{t("Btw")}{invoice.vat_percent != null
                    ? t(" ({value0}%)", { value0: invoice.vat_percent })
                    : ""}
                </span>
                <strong>{money(invoice.vat_cents, invoice.currency)}</strong>
              </div>
              <div className="inv-total-row">
                <span>{t("Totaal")}</span>
                <strong>{money(invoice.total_cents, invoice.currency)}</strong>
              </div>
            </div>
            {invoice.notes && (
              <section className="inv-notes">
                <h3>{t("Opmerkingen")}</h3>
                <p>{invoice.notes}</p>
              </section>
            )}
            <footer className="inv-footer">
              <p>
                {invoice.seller.iban
                  ? t("IBAN {value0}", { value0: invoice.seller.iban })
                  : t("Betaalrekening niet vastgelegd")}
              </p>
              <p>{t("Dit document is geen betalingsbewijs. Betaalstatus:")}{" "}
                {paymentStatusLabel(invoice.payment_status)}.
              </p>
            </footer>
          </article>
        )}
      </State>
    </main>
  );
}
export default InvoicePdfPage;
