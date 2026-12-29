import { isAppPreview } from '@/lib/publicSite';
import { t, useLanguage, getLanguage } from '@/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { getAccessMethods, login, requestLoginCode, startAccessSignIn, verifyLoginCode, type AccessMethod } from '@/api/auth';
import { accessSignInUrl } from './access-flow';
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
type CodeStage =
  | { step: 'request' }
  | { step: 'verify'; challengeId: string }
  | { step: 'select'; challengeId: string; selectionToken: string };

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
  const codeEnabled = import.meta.env.VITE_WELD_LOGIN_CODE === 'true';
  const [choosing, setChoosing] = useState(true);
  const [codeStage, setCodeStage] = useState<CodeStage | null>(null);
  const [code, setCode] = useState('');
  const [accessMethods, setAccessMethods] = useState<AccessMethod[]>([]);

  const [accessLookup, setAccessLookup] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [previewUnavailable, setPreviewUnavailable] = useState<boolean | null>(() => isAppPreview() ? null : false);

  useEffect(() => {
    let active = true;
    if (previewUnavailable !== false) return undefined;
    void getAccessMethods().then(result => {
      if (!active) return;
      if (!Array.isArray(result?.methods)) throw new Error('Invalid sign-in methods');
      const available = new Set(result.methods.map(method => method?.type));
      setAccessMethods((['passkeys', 'google'] as AccessMethod[]).filter(method => available.has(method)));
      setAccessLookup('ready');
    }).catch(() => {
      if (!active) return;
      setAccessMethods([]);
      setAccessLookup('failed');
    });
    return () => { active = false; };
  }, [previewUnavailable, accessAttempt]);

  function refreshAccess() {
    setAccessLookup('loading');
    setAccessAttempt(attempt => attempt + 1);
  }

  async function externalSignIn(method: AccessMethod) {
    if (submitting) return;
    setSubmitting(true);
    setPassword('');
    setCode('');
    setError(null);
    try {
      const started = await startAccessSignIn(method);
      window.location.assign(accessSignInUrl(method, started, location.search, from));
    } catch {
      setError(t("Inloggen met deze methode is nu niet gelukt. Probeer opnieuw of kies e-mail."));
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!isAppPreview()) return undefined;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6500);
    let active = true;
    fetch('/api/v1/ready', { credentials: 'omit', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const ready = response.ok ? await response.json() : null;
        if (active) setPreviewUnavailable(!(ready?.ok === true && ready.service === 'nen1090-api' && ready.schema?.ok === true));
      })
      .catch(() => { if (active) setPreviewUnavailable(true); })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, []);

  function switchMethod(method: 'choose' | 'mail' | 'code') {
    const useCode = method === 'code';
    if (useCode && !codeEnabled) return;
    setChoosing(method === 'choose');
    setPassword('');
    setVisible(false);
    setCode('');
    setCodeStage(useCode ? { step: 'request' } : null);
    setTenant(useCode ? '' : query.get('tenant') || '');
    setChoices([]);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (codeStage?.step === 'request') {
        const challenge = await requestLoginCode(email.trim());
        if (!challenge.ok || !challenge.challenge_id) throw new Error();
        setCodeStage({ step: 'verify', challengeId: challenge.challenge_id });
        return;
      }

      const response = codeStage
        ? await verifyLoginCode(
            codeStage.step === 'select'
              ? { challenge_id: codeStage.challengeId, selection_token: codeStage.selectionToken, tenant }
              : { challenge_id: codeStage.challengeId, code },
          )
        : await login({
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
      setCode('');
      setCodeStage(null);
      const continuation = new URLSearchParams(location.search);
      continuation.set('lang', getLanguage());
      window.location.replace(resolveLoginDestination(continuation.toString(), from));
    } catch (requestError) {
      setCode('');
      if (requestError instanceof ApiError) {
        const body = requestError.details as
          { detail?: { code?: string; tenants?: TenantChoice[]; selection_token?: string } } | undefined;
        if (
          body?.detail?.code === 'TENANT_SELECTION_REQUIRED' &&
          Array.isArray(body.detail.tenants) && body.detail.tenants.length
        ) {
          if (!codeStage) {
            setChoices(body.detail.tenants);
            setError(t("Kies de organisatie waarin je wilt werken."));
            return;
          }
          if (codeStage.step === 'verify' && requestError.status === 409 && body.detail.selection_token) {
            // The one-time code is consumed. Keep its short-lived replacement in memory only.
            setCodeStage({
              step: 'select',
              challengeId: codeStage.challengeId,
              selectionToken: body.detail.selection_token,
            });
            setChoices(body.detail.tenants);
            return;
          }
        }
        if (codeStage && requestError.status === 401) {
          if (codeStage.step === 'select') {
            switchMethod('code');
            setError(t("Vraag een nieuwe code aan om een organisatie te kiezen."));
          } else {
            setError(t("De code is onjuist of verlopen. Probeer het opnieuw of vraag een nieuwe code aan."));
          }
          return;
        }
      }
      if (codeStage) {
        setError(t("Inloggen met een code is nu niet gelukt. Probeer het later opnieuw."));
        return;
      }
      setError(getFriendlyAuthErrorMessage(requestError, t("Inloggen mislukt.")));
    } finally {
      setSubmitting(false);
    }
  }
  if (previewUnavailable !== false) return (
    <PublicAuthShell showDemo>
      <h1>{t("Inloggen bij WeldInspectPro")}</h1>
      {previewUnavailable && <p className="wi-auth-intro" role="status">{t("Deze testomgeving heeft nog geen eigen testserver. Inloggen is uitgeschakeld. Je kunt de demo wel gebruiken.")}</p>}
    </PublicAuthShell>
  );
  return (
    <PublicAuthShell showDemo>
      <h1>{t("Inloggen bij WeldInspectPro")}</h1>
      {choosing ? (
        <div>
          <p className="wi-auth-intro">{t("Kies hoe je wilt inloggen.")}</p>
          <div className="wi-sign-in-methods" role="group" aria-label={t("Inloggen")} aria-busy={accessLookup === 'loading'}>
            {accessLookup === 'loading' && <span className="wi-method-loading" aria-hidden="true" />}
            {accessMethods.includes('passkeys') && (
              <Button type="button" disabled={submitting} onClick={() => void externalSignIn('passkeys')}>
                {t("Inloggen met passkey")}
              </Button>
            )}
            <Button type="button" disabled={submitting} variant={accessMethods.includes('passkeys') ? 'secondary' : 'primary'}
              onClick={() => switchMethod('mail')}>
              {t("Inloggen met wachtwoord")}
            </Button>
            {accessLookup === 'loading' && <span className="wi-method-loading" aria-hidden="true" />}
            {accessMethods.includes('google') && (
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => void externalSignIn('google')}>
                {t("Inloggen met Google")}
              </Button>
            )}
            {codeEnabled && (
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => switchMethod('code')}>
                {t("Inloggen met e-mailcode")}
              </Button>
            )}
          </div>
          {accessLookup === 'failed' && (
            <div className="wi-auth-note" role="status">
              <p>{t("Extra inlogopties konden niet worden geladen. Je kunt doorgaan met e-mail.")}</p>
              <Button type="button" variant="secondary" disabled={submitting} onClick={refreshAccess}>
                {t("Inlogopties opnieuw laden")}
              </Button>
            </div>
          )}
          {accessLookup === 'ready' && !accessMethods.length && (
            <details className="wi-auth-tenant">
              <summary>{t("Andere inlogmogelijkheden")}</summary>
              <p>{t("Google en passkey zijn nu niet beschikbaar.")}</p>
              <Button type="button" variant="secondary" disabled={submitting} onClick={refreshAccess}>
                {t("Inlogopties opnieuw laden")}
              </Button>
            </details>
          )}
        </div>
      ) : (
        <p className="wi-auth-intro">{codeStage ? t("Inloggen met e-mailcode") : t("Inloggen met wachtwoord")}</p>
      )}
      {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
      {!choosing && <form onSubmit={handleSubmit}>
        <label>
          <span>{t("E-mail")}</span>
          <Input
            name="email"
            autoFocus
            type="email"
            value={email}
            readOnly={submitting || !!codeStage && codeStage.step !== 'request'}
            onChange={(event) => {
              setEmail(event.target.value);
              setChoices([]);
            }}
            autoComplete="email"
            required
          />
        </label>
        {codeStage?.step === 'verify' && (
          <>
            <InlineMessage tone="info">{t("Als je account deze optie ondersteunt, ontvang je per e-mail een code die 10 minuten geldig is.")}</InlineMessage>
            <label>
              <span>{t("E-mailcode (8 cijfers)")}</span>
              <Input name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus
                pattern="[0-9]{8}" maxLength={8} required value={code} readOnly={submitting}
                onChange={(event) => setCode(event.target.value)} />
            </label>
          </>
        )}
        {codeStage?.step === 'select' && (
          <InlineMessage tone="info">{t("Kies binnen twee minuten je organisatie.")}</InlineMessage>
        )}
        {!codeStage && (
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
        )}
        {choices.length ? (
          <label>
            <span>{t("Organisatie")}</span>
            <select
              name="tenant"
              disabled={submitting}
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
        <Button type="submit" disabled={submitting}>
          {submitting ? t("Bezig met inloggen…") : codeStage?.step === 'request' ? t("E-mailcode aanvragen") : t("Inloggen")}
        </Button>
        {codeStage && codeStage.step !== 'request' && (
          <Button type="button" variant="secondary" disabled={submitting} onClick={() => switchMethod('code')}>
            {t("Opnieuw beginnen")}
          </Button>
        )}
        {!codeStage && !choices.length ? (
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
      </form>}
      <div className="wi-auth-links">
        {!codeStage && <Link to={authContinuationPath('/forgot-password', location.search)}>{t("Wachtwoord vergeten?")}</Link>}
        {!choosing && <button type="button" disabled={submitting} onClick={() => switchMethod('choose')}>{t("Andere inlogmogelijkheden")}</button>}
      </div>
      {!choosing && !choices.length && (
        <p className="wi-auth-note">{t("Je organisatie wordt na aanmelden automatisch gekozen. Bij meerdere organisaties kies je waar je verdergaat.")}</p>
      )}
    </PublicAuthShell>
  );
}
