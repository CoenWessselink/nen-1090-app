import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { exchangeAccessSession, type AccessMethod } from '@/api/auth';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { t, useLanguage } from '@/i18n';
import { getLanguage } from '@/i18n/language';
import { useAuthStore } from '@/app/store/auth-store';
import PublicAuthShell from './PublicAuthShell';
import { authContinuationPath, resolveLoginDestination } from './auth-utils';

type Choice = { id: string; name: string; display_name?: string };

export default function AccessCallbackPage() {
  useLanguage();
  const { method } = useParams();
  const location = useLocation();
  const state = new URLSearchParams(location.search).get('state') || '';
  const setSession = useAuthStore(store => store.setSession);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [tenant, setTenant] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const started = useRef('');
  const mounted = useRef(false);

  const verify = useCallback(async (selected?: string) => {
    setBusy(true);
    setError(false);
    if (!['google', 'passkeys'].includes(method || '') || !/^[A-Za-z0-9_-]{43}$/.test(state)) {
      setError(true);
      setBusy(false);
      return;
    }
    try {
      const result = await exchangeAccessSession({ method: method as AccessMethod, state, ...(selected ? { tenant: selected } : {}) });
      if (!mounted.current) return;
      if (!result.access_token || !result.user?.email) throw new Error('Invalid session');
      setSession(result.access_token, {
        email: result.user.email, tenant: result.user.tenant, tenantDisplayName: result.user.tenant_display_name,
        tenantId: result.user.tenant_id, role: result.user.role, name: result.user.name,
      }, result.refresh_token || null);
      const continuation = new URLSearchParams(location.search);
      continuation.set('lang', getLanguage());
      window.location.replace(resolveLoginDestination(continuation.toString()));
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof ApiError && failure.status === 409) {
        const detail = (failure.details as { detail?: { code?: string; tenants?: Choice[] } })?.detail;
        if (detail?.code === 'TENANT_SELECTION_REQUIRED' && Array.isArray(detail.tenants) && detail.tenants.length) {
          setChoices(detail.tenants);
          return;
        }
      }
      setChoices([]);
      setError(true);
    } finally { if (mounted.current) setBusy(false); }
  }, [method, state, setSession, location.search]);

  useEffect(() => {
    mounted.current = true;
    const key = method + ':' + state;
    if (started.current !== key) { started.current = key; void verify(); }
    return () => { mounted.current = false; };
  }, [method, state, verify]);

  return <PublicAuthShell>
    <h1 lang="en">Log in to WeldInspectPro</h1>
    {busy && <p role="status">{t("Je aanmelding wordt gecontroleerd…")}</p>}
    {error && <InlineMessage tone="danger">{t("Je aanmelding kon niet worden bevestigd. Begin opnieuw of log in met e-mail.")}</InlineMessage>}
    {choices.length > 0 && <form onSubmit={event => { event.preventDefault(); if (!busy && tenant) void verify(tenant); }}>
      <label><span>{t("Organisatie")}</span>
        <select name="tenant" value={tenant} required disabled={busy} onChange={event => setTenant(event.target.value)}>
          <option value="">{t("Kies je organisatie")}</option>
          {choices.map(choice => <option key={choice.id} value={choice.name}>{choice.display_name || choice.name}</option>)}
        </select>
      </label>
      <Button type="submit" disabled={busy || !tenant}>{t("Inloggen")}</Button>
    </form>}
    <p className="wi-auth-note"><Link to={authContinuationPath('/login', location.search)}>{t("Terug naar inloggen")}</Link></p>
  </PublicAuthShell>;
}
