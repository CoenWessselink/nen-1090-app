import { t, useLanguage } from '@/i18n';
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
import { getFriendlyAuthErrorMessage, authContinuationPath, resolveLoginDestination } from './auth-utils';
export const passwordRules = [
  { get label() { return t("Minimaal 10 tekens"); }, test: (v: string) => v.length >= 10 },
  {
    get label() { return t("Een hoofdletter en een kleine letter"); },
    test: (v: string) => /[A-Z]/.test(v) && /[a-z]/.test(v),
  },
  { get label() { return t("Een cijfer"); }, test: (v: string) => /\d/.test(v) },
  { get label() { return t("Een speciaal teken"); }, test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];
export function validatePassword(password: string, confirmation: string) {
  if (passwordRules.some((rule) => !rule.test(password)))
    return t("Vul een wachtwoord in dat aan de vermelde eisen voldoet.");
  if (password !== confirmation) return t("De wachtwoorden komen niet overeen.");
  return null;
}
type Mode = 'activate' | 'reset' | 'change';
export function PasswordPage({ mode }: { mode: Mode }) {
  useLanguage();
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
      ? t("Account activeren")
      : mode === 'change'
        ? t("Wachtwoord wijzigen")
        : t("Nieuw wachtwoord instellen");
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
          next: resolveLoginDestination(location.search),
        });
      else if (mode === 'reset')
        await confirmPasswordReset({
          token,
          password,
          confirm_password: confirmation,
          next: resolveLoginDestination(location.search),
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
          t("De wijziging is niet opgeslagen. Probeer opnieuw."),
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
          ? t("Stel je wachtwoord in om je uitgenodigde account te activeren.")
          : mode === 'change'
            ? t("Werk je wachtwoord bij vanuit je beveiligde account.")
            : t("Kies een nieuw wachtwoord voor jouw account.")}
      </p>
      {missing ? (
        <InlineMessage tone="warning">{t("Deze link is onvolledig. Open de volledige link uit je e-mail of vraag een nieuwe herstellink aan.")}</InlineMessage>
      ) : null}
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      {success ? (
        <>
          <InlineMessage tone="success">
            {mode === 'activate'
              ? t("Je account is geactiveerd. Je kunt nu inloggen.")
              : t("Je wachtwoord is opgeslagen.")}
          </InlineMessage>
          <div className="wi-auth-success-actions">
            <Link
              className="btn btn-primary"
              to={authContinuationPath(mode === 'change' ? '/dashboard' : '/login', location.search)}
            >
              {mode === 'change' ? t("Terug naar mijn werk") : t("Naar inloggen")}
            </Link>
          </div>
        </>
      ) : !missing ? (
        <form onSubmit={submit}>
          {mode === 'change' ? (
            <label>
              <span>{t("Huidig wachtwoord")}</span>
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
            <span>{t("Nieuw wachtwoord")}</span>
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
                aria-label={show ? t("Wachtwoord verbergen") : t("Wachtwoord tonen")}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <label>
            <span>{t("Bevestig nieuw wachtwoord")}</span>
            <Input
              type={show ? 'text' : 'password'}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <ul className="wi-password-rules" aria-label={t("Wachtwoordeisen")}>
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
              ? t("Opslaan…")
              : mode === 'activate'
                ? t("Account activeren")
                : t("Wachtwoord opslaan")}
          </Button>
        </form>
      ) : null}
      {!success ? (
        <div className="wi-auth-success-actions">
          <Link
            to={authContinuationPath(
              missing
                ? '/forgot-password'
                : mode === 'change'
                  ? '/dashboard'
                  : '/login', location.search)
            }
          >
            {missing
              ? t("Nieuwe herstellink aanvragen")
              : mode === 'change'
                ? t("Annuleren")
                : t("Terug naar inloggen")}
          </Link>
        </div>
      ) : null}
    </PublicAuthShell>
  );
}
