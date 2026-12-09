import { t, useLanguage, getLanguage } from '@/i18n';
import { useMemo, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { login } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuthStore } from '@/app/store/auth-store';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import {
  getFriendlyAuthErrorMessage,
  resolveLoginDestination,
  authContinuationPath,
} from '@/features/auth/auth-utils';
import { PublicAuthShell } from './PublicAuthShell';

type TenantChoice = { id: string; name: string; display_name?: string };
export default function LoginPage() {
  useLanguage();
  const location = useLocation();
  const setSession = useAuthStore((state) => state.setSession);
  const from = (location.state as { from?: string } | null)?.from;
  const query = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );
  const [tenant, setTenant] = useState(() => query.get('tenant') || '');
  const [email, setEmail] = useState(() => query.get('email') || '');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [choices, setChoices] = useState<TenantChoice[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await login({
        email: email.trim(),
        password,
        tenant: tenant.trim() || undefined,
      });
      if (!response.access_token || !response.user?.email)
        throw new Error(
          t("Aanmelden kon niet worden bevestigd. Probeer opnieuw."),
        );
      setSession(
        response.access_token,
        {
          email: response.user.email,
          tenant: response.user.tenant,
          tenantDisplayName: response.user.tenant_display_name,
          tenantId: response.user.tenant_id,
          role: response.user.role,
          name: response.user.name,
        },
        response.refresh_token || null,
      );
      setPassword('');
      const continuation = new URLSearchParams(location.search);
      continuation.set('lang', getLanguage());
      window.location.replace(resolveLoginDestination(continuation.toString(), from));
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        const body = requestError.details as
          { detail?: { code?: string; tenants?: TenantChoice[] } } | undefined;
        if (
          body?.detail?.code === 'TENANT_SELECTION_REQUIRED' &&
          Array.isArray(body.detail.tenants)
        ) {
          setChoices(body.detail.tenants);
          setError(t("Kies de organisatie waarin je wilt werken."));
          return;
        }
      }
      setError(getFriendlyAuthErrorMessage(requestError, t("Inloggen mislukt.")));
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <PublicAuthShell>
      <h1 lang="en">Log in to WeldInspectPro</h1>
      <p className="wi-auth-intro">{t("Log in en ga verder waar je gebleven was.")}</p>
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      <form onSubmit={handleSubmit}>
        <label>
          <span>{t("E-mail")}</span>
          <Input
            name="email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setChoices([]);
            }}
            autoComplete="email"
            required
          />
        </label>
        <label>
          <span>{t("Wachtwoord")}</span>
          <span className="wi-password-field">
            <Input
              name="password"
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              aria-label={visible ? t("Wachtwoord verbergen") : t("Wachtwoord tonen")}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
        {choices.length ? (
          <label>
            <span>{t("Organisatie")}</span>
            <select
              name="tenant"
              value={tenant}
              onChange={(e) => setTenant(e.target.value)}
              required
            >
              <option value="">{t("Kies je organisatie")}</option>
              {choices.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.display_name || t.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="wi-auth-links">
          <Link to={authContinuationPath('/forgot-password', location.search)}>{t("Wachtwoord vergeten?")}</Link>
        </div>
        <Button type="submit" disabled={submitting}>
          {submitting ? t("Bezig met inloggen…") : t("Inloggen")}
        </Button>
        {!choices.length ? (
          <details className="wi-auth-tenant" open={tenant ? true : undefined}>
            <summary>{t("Andere organisatie selecteren")}</summary>
            <label>
              <span>{t("Organisatienaam (optioneel)")}</span>
              <Input
                name="tenant"
                value={tenant}
                onChange={(event) => setTenant(event.target.value)}
                autoComplete="organization"
                placeholder={t("Automatisch kiezen")}
              />
            </label>
          </details>
        ) : null}
      </form>
      <p className="wi-auth-note">{t("Je organisatie wordt na aanmelden automatisch gekozen. Bij meerdere organisaties kies je waar je verdergaat.")}</p>
      <p className="wi-auth-note"><a href="mailto:info@weldinspectpro.com">info@weldinspectpro.com</a></p>
      <p className="wi-auth-note"><a href={`/demo/?lang=${getLanguage()}`}>{t("Eerst zelf proberen? Open de demo")}</a></p>
    </PublicAuthShell>
  );
}
