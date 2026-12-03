import { t, useLanguage } from '@/i18n';
import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { useAccess } from '@/hooks/useAccess';
import { ApiError, downloadUrlAsBlob } from '@/api/client';
import {
  useCompanySettings,
  useUpdateCompanySettings,
  useUploadCompanyLogo,
} from '@/hooks/useSettings';
const fields = [
  ['company_name', 'Bedrijfsnaam', 'text'],
  ['contact_person', 'Contactpersoon', 'text'],
  ['address_line_1', 'Adres', 'text'],
  ['address_line_2', 'Adresaanvulling', 'text'],
  ['postal_code', 'Postcode', 'text'],
  ['city', 'Plaats', 'text'],
  ['country', 'Land', 'text'],
  ['phone', 'Telefoon', 'tel'],
  ['email', 'E-mail', 'email'],
  ['billing_email', 'E-mailadres voor facturen', 'email'],
  ['website', 'Website', 'text'],
  ['kvk_number', 'KvK-nummer', 'text'],
  ['vat_number', 'Btw-nummer', 'text'],
] as const;
export function CompanySettingsCard() {
  useLanguage();
  const company = useCompanySettings();
  const updateMutation = useUpdateCompanySettings();
  const uploadMutation = useUploadCompanyLogo();
  const canWrite = useAccess('settings.write');
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [base, setBase] = useState<Record<string, unknown> | null>(null);
  const [comparison, setComparison] = useState<Record<string, unknown> | null>(
    null,
  );
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [logoAttempt, setLogoAttempt] = useState(0);
  const data = (company.data || {}) as Record<string, unknown>;
  const logoPath =
    typeof data.logo_download_url === 'string' ? data.logo_download_url : '';
  useEffect(() => {
    setLogoUrl(null);
    setLogoError(false);
    if (!logoPath) return undefined;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    void downloadUrlAsBlob(logoPath, { signal: controller.signal })
      .then(({ blob }) => {
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setLogoUrl(objectUrl);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLogoError(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [logoPath, logoAttempt]);
  const snapshot = base || data;
  const value = (key: string) => String(draft[key] ?? snapshot[key] ?? '');
  type ProfileConflict = {
    field: string;
    profile_value: string | null;
    legacy_value: string | null;
  };
  const conflicts = (
    Array.isArray(snapshot.profile_conflicts) ? snapshot.profile_conflicts : []
  ) as ProfileConflict[];
  const formKey = (key: string) =>
    key === 'company_email'
      ? 'email'
      : key === 'chamber_of_commerce'
        ? 'kvk_number'
        : key;
  function edit(key: string, next: string) {
    setBase((current) => current || data);
    setDraft((current) => ({ ...current, [key]: next }));
  }
  async function compareLatest() {
    const result = await company.refetch();
    if (result.isError || !result.data) {
      setMessage({
        text: t("Actuele gegevens konden niet worden geladen. Je invoer blijft bewaard."),
        error: true,
      });
      return;
    }
    const latest = result.data as Record<string, unknown>;
    setComparison(latest);
    setChoices(
      Object.fromEntries(
        fields.map(([key]) => [
          key,
          draft[key] === undefined ? String(latest[key] ?? '') : value(key),
        ]),
      ),
    );
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canWrite || updateMutation.isPending) return;
    setMessage(null);
    try {
      await updateMutation.mutateAsync({
        ...Object.fromEntries(fields.map(([key]) => [key, value(key).trim()])),
        expected_revision: snapshot.revision,
        reason: 'Bedrijfsgegevens bijgewerkt via organisatie-instellingen',
        confirm_profile_conflicts: confirmed,
      });
      setDraft({});
      setBase(null);
      setComparison(null);
      setStale(false);
      setConfirmed(false);
      setMessage({ text: t("Bedrijfsgegevens opgeslagen."), error: false });
    } catch (error) {
      setStale(error instanceof ApiError && error.status === 409);
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : t("Opslaan is niet gelukt. Je wijzigingen blijven staan."),
        error: true,
      });
    }
  }
  async function upload(file: File) {
    if (!canWrite) return;
    setMessage(null);
    try {
      await uploadMutation.mutateAsync(file);
      setMessage({ text: t("Logo opgeslagen."), error: false });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error
            ? error.message
            : t("Het logo is niet opgeslagen. Probeer opnieuw."),
        error: true,
      });
    }
  }
  if (company.isLoading) return <LoadingState label={t("Organisatie laden…")} />;
  if (company.isError)
    return (
      <ErrorState
        title={t("Organisatie niet geladen")}
        description={t("Probeer de bedrijfsgegevens opnieuw op te halen.")}
        onRetry={() => void company.refetch()}
      />
    );
  return (
    <Card>
      <h2>{t("Bedrijfsgegevens")}</h2>
      <p className="list-subtle">{t("Dezelfde bedrijfsgegevens worden gebruikt in je klantdossier, facturatie en rapporten.")}</p>
      {message ? (
        <InlineMessage tone={message.error ? 'danger' : 'success'}>
          {message.text}
        </InlineMessage>
      ) : null}
      {!canWrite ? (
        <InlineMessage tone="neutral">{t("Je kunt deze gegevens bekijken. Wijzigen is voorbehouden aan een beheerder.")}</InlineMessage>
      ) : null}
      {stale && !comparison ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => void compareLatest()}
        >{t("Actuele gegevens vergelijken")}</Button>
      ) : null}
      {comparison ? (
        <section className="wi-panel">
          <h3>{t("Controleer de gewijzigde gegevens")}</h3>
          <p>{t("Je invoer is bewaard. Kies per verschil welke waarde je wilt gebruiken.")}</p>
          <div className="responsive-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>{t("Gegeven")}</th>
                  <th>{t("Jouw invoer")}</th>
                  <th>{t("Actueel opgeslagen")}</th>
                  <th>{t("Gebruiken")}</th>
                </tr>
              </thead>
              <tbody>
                {fields
                  .filter(
                    ([key]) => value(key) !== String(comparison[key] ?? ''),
                  )
                  .map(([key, label]) => (
                    <tr key={key}>
                      <th>{t(label)}</th>
                      <td>{value(key) || t("Leeg")}</td>
                      <td>{String(comparison[key] ?? '') || t("Leeg")}</td>
                      <td>
                        <select
                          aria-label={t("{value0} na vergelijking", { value0: label })}
                          value={
                            choices[key] === String(comparison[key] ?? '')
                              ? 'server'
                              : 'local'
                          }
                          onChange={(event) =>
                            setChoices((previous) => ({
                              ...previous,
                              [key]:
                                event.target.value === 'server'
                                  ? String(comparison[key] ?? '')
                                  : value(key),
                            }))
                          }
                        >
                          <option value="server">{t("Actuele waarde")}</option>
                          <option value="local">{t("Mijn invoer")}</option>
                        </select>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <Button
            type="button"
            onClick={() => {
              setBase(comparison);
              setDraft(choices);
              setComparison(null);
              setStale(false);
              setMessage(null);
              setConfirmed(false);
            }}
          >{t("Verder met gekozen waarden")}</Button>
        </section>
      ) : null}
      {conflicts.length ? (
        <section className="wi-panel">
          <h3>{t("Controleer bestaande verschillen")}</h3>
          <p>{t("Er waren verschillende bedrijfsgegevens opgeslagen. Het klantdossier is de basis; hieronder blijven de andere waarden beschikbaar ter vergelijking.")}</p>
          <div className="responsive-table-wrap">
            <table className="wi-table">
              <thead>
                <tr>
                  <th>{t("Gegeven")}</th>
                  <th>{t("Klantdossier")}</th>
                  <th>{t("Eerdere organisatiegegevens")}</th>
                  <th>{t("Keuze")}</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((conflict) => (
                  <tr key={conflict.field}>
                    <th>
                      {fields.find(
                        ([key]) => key === formKey(conflict.field),
                      )?.[1] || conflict.field}
                    </th>
                    <td>{conflict.profile_value || t("Leeg")}</td>
                    <td>{conflict.legacy_value || t("Leeg")}</td>
                    <td>
                      {canWrite &&
                      fields.some(
                        ([key]) => key === formKey(conflict.field),
                      ) ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            edit(
                              formKey(conflict.field),
                              conflict.legacy_value || '',
                            )
                          }
                        >{t("Eerdere waarde overnemen")}</Button>
                      ) : (
                        t("Controleer in klantdossier")
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canWrite ? (
            <label className="wi-actions">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />{' '}{t("Ik heb deze verschillen gecontroleerd en bevestig de hieronder ingevulde gegevens.")}</label>
          ) : null}
        </section>
      ) : null}
      <form onSubmit={save}>
        <div className="wi-form-fields">
          {fields.map(([key, label, type]) => (
            <label
              key={key}
              className={key === 'company_name' ? 'wi-field-wide' : undefined}
            >
              <span>{t(label)}</span>
              <Input
                type={type}
                required={key === 'company_name'}
                value={value(key)}
                disabled={!canWrite}
                onChange={(event) => edit(key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="wi-editor-footer">
          <Button
            type="submit"
            disabled={
              !canWrite ||
              updateMutation.isPending ||
              !Number.isInteger(snapshot.revision) ||
              stale ||
              !!comparison ||
              (conflicts.length > 0 && !confirmed) ||
              (!Object.keys(draft).length && !confirmed)
            }
          >
            {updateMutation.isPending ? t("Opslaan…") : t("Wijzigingen opslaan")}
          </Button>
        </div>
      </form>
      <hr />
      <div className="wi-logo-settings">
        <h3>{t("Bedrijfslogo")}</h3>
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={t("Huidig bedrijfslogo")}
            style={{
              maxHeight: 80,
              maxWidth: 200,
              objectFit: 'contain',
              marginBottom: 15,
            }}
          />
        ) : logoError ? (
          <InlineMessage tone="warning">{t("Het logo kon niet worden geladen.")}{' '}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setLogoAttempt((value) => value + 1)}
            >{t("Opnieuw proberen")}</Button>
          </InlineMessage>
        ) : logoPath ? (
          <p className="list-subtle">{t("Logo laden…")}</p>
        ) : (
          <p className="list-subtle">{t("Er is nog geen logo toegevoegd.")}</p>
        )}
        <label className="btn btn-secondary">
          <Upload size={16} />
          {uploadMutation.isPending ? t("Uploaden…") : t("Logo kiezen")}
          <input
            type="file"
            aria-label={t("Bedrijfslogo uploaden")}
            accept="image/png,image/jpeg,image/webp"
            disabled={!canWrite || uploadMutation.isPending}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
              event.target.value = '';
            }}
          />
        </label>
      </div>
    </Card>
  );
}
