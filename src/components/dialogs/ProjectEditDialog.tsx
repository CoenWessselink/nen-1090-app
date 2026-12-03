import { t, useLanguage } from '@/i18n';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/overlays/Modal';
import { Button } from '@/components/ui/Button';

export type ProjectEditValues = {
  id: string;
  projectnummer: string;
  name: string;
  client_name: string;
  execution_class: string;
  status: string;
};

export function ProjectEditDialog({
  open,
  initialValues,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initialValues: ProjectEditValues | null;
  onClose: () => void;
  onSubmit: (values: ProjectEditValues) => Promise<void>;
}) {
  useLanguage();
  const [values, setValues] = useState<ProjectEditValues | null>(initialValues);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValues(initialValues);
    setError(null);
  }, [initialValues, open]);

  if (!open || !values) return null;

  return (
    <Modal open={open} onClose={onClose} title={t("Project wijzigen")} size="medium">
      <form
        className="form-grid"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError(null);
          try {
            await onSubmit(values);
            onClose();
          } catch (submitError) {
            setError(submitError instanceof Error ? submitError.message : t("Project opslaan mislukt."));
          } finally {
            setSaving(false);
          }
        }}
      >
        <label>
          <span>{t("Projectnummer")}</span>
          <input value={values.projectnummer} onChange={(event) => setValues({ ...values, projectnummer: event.target.value })} />
        </label>
        <label>
          <span>{t("Projectnaam")}</span>
          <input value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} />
        </label>
        <label>
          <span>{t("Opdrachtgever")}</span>
          <input value={values.client_name} onChange={(event) => setValues({ ...values, client_name: event.target.value })} />
        </label>
        <label>
          <span>{t("Executieklasse")}</span>
          <select value={values.execution_class} onChange={(event) => setValues({ ...values, execution_class: event.target.value })}>
            <option value="EXC1">{t("EXC1")}</option>
            <option value="EXC2">{t("EXC2")}</option>
            <option value="EXC3">{t("EXC3")}</option>
            <option value="EXC4">{t("EXC4")}</option>
          </select>
        </label>
        <label>
          <span>{t("Status")}</span>
          <select value={values.status} onChange={(event) => setValues({ ...values, status: event.target.value })}>
            <option value="concept">{t("Concept")}</option>
            <option value="in_controle">{t("In controle")}</option>
            <option value="in_uitvoering">{t("In uitvoering")}</option>
            <option value="gereed">{t("Gereed")}</option>
          </select>
        </label>
        {error ? <div className="inline-error">{error}</div> : null}
        <div className="dialog-actions">
          <Button type="button" variant="secondary" onClick={onClose}>{t("Annuleren")}</Button>
          <Button type="submit" disabled={saving}>{saving ? t("Opslaan…") : t("Opslaan")}</Button>
        </div>
      </form>
    </Modal>
  );
}
