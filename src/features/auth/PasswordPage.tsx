import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, Circle, Eye, EyeOff } from 'lucide-react';
import {
  activateAccount,
  changePassword,
  confirmPasswordReset,
} from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { PublicAuthShell } from './PublicAuthShell';
import { getFriendlyAuthErrorMessage } from './auth-utils';
export const passwordRules = [
  { label: 'Minimaal 10 tekens', test: (v: string) => v.length >= 10 },
  {
    label: 'Een hoofdletter en een kleine letter',
    test: (v: string) => /[A-Z]/.test(v) && /[a-z]/.test(v),
  },
  { label: 'Een cijfer', test: (v: string) => /\d/.test(v) },
  { label: 'Een speciaal teken', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];
export function validatePassword(password: string, confirmation: string) {
  if (passwordRules.some((rule) => !rule.test(password)))
    return 'Vul een wachtwoord in dat aan de vermelde eisen voldoet.';
  if (password !== confirmation) return 'De wachtwoorden komen niet overeen.';
  return null;
}
type Mode = 'activate' | 'reset' | 'change';
export function PasswordPage({ mode }: { mode: Mode }) {
  const location = useLocation();
  const token = useMemo(
    () => new URLSearchParams(location.search).get('token') || '',
    [location.search],
  );
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const title =
    mode === 'activate'
      ? 'Account activeren'
      : mode === 'change'
        ? 'Wachtwoord wijzigen'
        : 'Nieuw wachtwoord instellen';
  const missing = mode !== 'change' && !token;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const invalid = validatePassword(password, confirmation);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (missing) return;
    setBusy(true);
    try {
      if (mode === 'activate')
        await activateAccount({
          token,
          password,
          confirm_password: confirmation,
        });
      else if (mode === 'reset')
        await confirmPasswordReset({
          token,
          password,
          confirm_password: confirmation,
        });
      else
        await changePassword({
          current_password: current,
          new_password: password,
          confirm_password: confirmation,
        });
      setSuccess(true);
      setPassword('');
      setConfirmation('');
      setCurrent('');
    } catch (e) {
      setError(
        getFriendlyAuthErrorMessage(
          e,
          'De wijziging is niet opgeslagen. Probeer opnieuw.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <PublicAuthShell>
      <h1>{title}</h1>
      <p className="wi-auth-intro">
        {mode === 'activate'
          ? 'Stel je wachtwoord in om je uitgenodigde account te activeren.'
          : mode === 'change'
            ? 'Werk je wachtwoord bij vanuit je beveiligde account.'
            : 'Kies een nieuw wachtwoord voor jouw account.'}
      </p>
      {missing ? (
        <InlineMessage tone="warning">
          Deze link is onvolledig. Open de volledige link uit je e-mail of vraag
          een nieuwe herstellink aan.
        </InlineMessage>
      ) : null}
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      {success ? (
        <>
          <InlineMessage tone="success">
            {mode === 'activate'
              ? 'Je account is geactiveerd. Je kunt nu inloggen.'
              : 'Je wachtwoord is opgeslagen.'}
          </InlineMessage>
          <div className="wi-auth-success-actions">
            <Link
              className="btn btn-primary"
              to={mode === 'change' ? '/dashboard' : '/login'}
            >
              {mode === 'change' ? 'Terug naar mijn werk' : 'Naar inloggen'}
            </Link>
          </div>
        </>
      ) : !missing ? (
        <form onSubmit={submit}>
          {mode === 'change' ? (
            <label>
              <span>Huidig wachtwoord</span>
              <Input
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
          ) : null}
          <label>
            <span>Nieuw wachtwoord</span>
            <span className="wi-password-field">
              <Input
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <label>
            <span>Bevestig nieuw wachtwoord</span>
            <Input
              type={show ? 'text' : 'password'}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <ul className="wi-password-rules" aria-label="Wachtwoordeisen">
            {passwordRules.map((rule) => (
              <li key={rule.label} data-met={rule.test(password)}>
                {rule.test(password) ? (
                  <Check size={13} />
                ) : (
                  <Circle size={11} />
                )}
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>
          <Button type="submit" disabled={busy}>
            {busy
              ? 'Opslaan…'
              : mode === 'activate'
                ? 'Account activeren'
                : 'Wachtwoord opslaan'}
          </Button>
        </form>
      ) : null}
      {!success ? (
        <div className="wi-auth-success-actions">
          <Link
            to={
              missing
                ? '/forgot-password'
                : mode === 'change'
                  ? '/dashboard'
                  : '/login'
            }
          >
            {missing
              ? 'Nieuwe herstellink aanvragen'
              : mode === 'change'
                ? 'Annuleren'
                : 'Terug naar inloggen'}
          </Link>
        </div>
      ) : null}
    </PublicAuthShell>
  );
}
