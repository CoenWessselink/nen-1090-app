import { t, useLanguage, LanguageSelect } from '@/i18n';
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  getBillingPaymentStatus,
  refreshBillingPaymentStatus,
  type BillingCheckoutResponse,
} from "@/api/billing";
import { Button } from "@/components/ui/Button";
import { Notice, money } from "@/features/superadmin/customers/customer-ui";
import { OrderConfirmationDetails } from './OrderConfirmationDetails';

export default function BillingSuccessPage() {
  useLanguage();
  const [params] = useSearchParams();
  const paymentId = params.get("payment_id");
  const [payment, setPayment] = useState<BillingCheckoutResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checks = 0;
    async function check() {
      if (!paymentId) return;
      try {
        const result = await getBillingPaymentStatus(paymentId);
        if (!alive) return;
        setPayment(result);
        setError(null);
        if (
          [
            "paid",
            "payment_confirmed",
            "failed",
            "canceled",
            "expired",
            "reconciliation_required",
          ].includes(result.status)
        )
          return;
      } catch (failure) {
        if (alive) setError(failure);
      }
      checks += 1;
      if (alive && checks < 15) timer = setTimeout(() => void check(), 3000);
      else if (alive) setTimedOut(true);
    }
    void check();
    return () => {
      alive = false;
      mounted.current = false;
      if (timer) clearTimeout(timer);
    };
  }, [paymentId]);
  async function refresh() {
    if (!paymentId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await refreshBillingPaymentStatus(paymentId);
      if (mounted.current) setPayment(result);
    } catch (failure) {
      if (mounted.current) setError(failure);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const paid =
    payment?.status === "paid" || payment?.status === "payment_confirmed";
  const failed = ["failed", "canceled", "expired"].includes(
    payment?.status || "",
  );
  const title = !paymentId
    ? t("Betaalreferentie ontbreekt")
    : paid
      ? t("Betaling bevestigd")
      : failed
        ? t("Betaling niet voltooid")
        : t("Betaling controleren");
  return (
    <main className="wi-page" data-page="payment-status">
      <LanguageSelect />
      <section className="wi-panel customer-panel-body">
        <h1>{title}</h1>
        <Notice error={error} />
        {!paymentId ? (
          <p>{t("Deze pagina bevat geen betaalreferentie. Controleer uw facturen; een actief abonnement is geen bevestiging van een nieuwe betaling.")}</p>
        ) : (
          <>
            {payment && (
              <p>
                {money(payment.amount_cents, payment.currency)} ·{" "}
                {payment.seats}{t(" gebruikersplaatsen ·")}{" "}
                {payment.billing_cycle === "monthly"
                  ? t("maandelijks")
                  : t("jaarlijks")}
              </p>
            )}
            <p role="status">
              {paid
                ? payment?.provider_subscription_ready
                  ? t("De betaalprovider heeft de betaling bevestigd. De factuur en terugkerende betaalafspraak zijn vastgelegd.")
                  : t("De betaling is bevestigd. De terugkerende betaalafspraak vraagt nog controle; start geen tweede betaling.")
                : failed
                  ? t("De betaalprovider heeft deze betaling niet voltooid. Uw bestaande gegevens blijven bewaard.")
                  : payment?.status === "reconciliation_required"
                    ? t("De reactie van de betaalprovider moet worden gecontroleerd. Neem contact op met uw beheerder en start geen tweede betaling.")
                    : timedOut
                      ? t("Er is nog geen definitieve bevestiging. U kunt de status opnieuw opvragen of later terugkomen.")
                      : t("We wachten op de bevestiging van de betaalprovider.")}
            </p>
            {!failed && (!paid || !payment?.provider_subscription_ready) && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void refresh()}
              >
                {busy
                  ? t("Controleren…")
                  : t("Status bij betaalprovider controleren")}
              </Button>
            )}
            {payment && <OrderConfirmationDetails payment={payment} />}
          </>
        )}
        <div className="customer-actions">
          <Link className="customer-link" to="/billing">{t("Abonnement en facturen")}</Link>
          <Link className="customer-link" to="/dashboard">{t("Naar dashboard")}</Link>
        </div>
      </section>
    </main>
  );
}
