import { t, useLanguage } from '@/i18n';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { requestPasswordReset } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { getFriendlyAuthErrorMessage, authContinuationPath, resolveLoginDestination } from './auth-utils';
import { PublicAuthShell } from './PublicAuthShell';
export function ForgotPasswordPage() {
  useLanguage();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset({ email: email.trim(), next: resolveLoginDestination(location.search) });
      setSent(true);
    } catch (e) {
      setError(
        getFriendlyAuthErrorMessage(
          e,
          t("Herstellink aanvragen mislukt. Probeer opnieuw."),
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <PublicAuthShell>
      <h1>{t("Wachtwoord vergeten")}</h1>
      <p className="wi-auth-intro">{t("Vraag een link aan om zelf een nieuw wachtwoord te kiezen.")}</p>
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      {sent ? (
        <>
          <InlineMessage tone="success">{t("Als dit e-mailadres bij een account hoort, ontvang je instructies om je wachtwoord te herstellen.")}</InlineMessage>
          <p className="wi-auth-note">{t("Controleer ook je ongewenste e-mail. De link is tijdelijk geldig.")}</p>
        </>
      ) : (
        <form onSubmit={submit}>
          <label>
            <span>{t("E-mail")}</span>
            <Input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <Button type="submit" disabled={submitting}>
            {submitting ? t("Aanvragen…") : t("Herstellink aanvragen")}
          </Button>
        </form>
      )}
      <div className="wi-auth-success-actions">
        <Link className="btn btn-secondary" to={authContinuationPath('/login', location.search)}>{t("Terug naar inloggen")}</Link>
      </div>
    </PublicAuthShell>
  );
}
export default ForgotPasswordPage;
