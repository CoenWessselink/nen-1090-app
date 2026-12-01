import { useState } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { getFriendlyAuthErrorMessage } from './auth-utils';
import { PublicAuthShell } from './PublicAuthShell';
export function ForgotPasswordPage() {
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
      await requestPasswordReset({ email: email.trim() });
      setSent(true);
    } catch (e) {
      setError(
        getFriendlyAuthErrorMessage(
          e,
          'Herstellink aanvragen mislukt. Probeer opnieuw.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <PublicAuthShell>
      <h1>Wachtwoord vergeten</h1>
      <p className="wi-auth-intro">
        Vraag een link aan om zelf een nieuw wachtwoord te kiezen.
      </p>
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      {sent ? (
        <>
          <InlineMessage tone="success">
            Als dit e-mailadres bij een account hoort, ontvang je instructies om
            je wachtwoord te herstellen.
          </InlineMessage>
          <p className="wi-auth-note">
            Controleer ook je ongewenste e-mail. De link is tijdelijk geldig.
          </p>
        </>
      ) : (
        <form onSubmit={submit}>
          <label>
            <span>E-mail</span>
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
            {submitting ? 'Aanvragen…' : 'Herstellink aanvragen'}
          </Button>
        </form>
      )}
      <div className="wi-auth-success-actions">
        <Link className="btn btn-secondary" to="/login">
          Terug naar inloggen
        </Link>
      </div>
    </PublicAuthShell>
  );
}
export default ForgotPasswordPage;
