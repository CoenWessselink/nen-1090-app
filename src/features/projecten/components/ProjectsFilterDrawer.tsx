import { t, useLanguage } from '@/i18n';
import { Drawer } from '@/components/overlays/Drawer';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';

export type ProjectFilterState = {
  opdrachtgever: string;
  executionClass: string;
  status: string;
};

export function ProjectsFilterDrawer({
  open,
  values,
  onChange,
  onClose,
  onReset,
}: {
  open: boolean;
  values: ProjectFilterState;
  onChange: (patch: Partial<ProjectFilterState>) => void;
  onClose: () => void;
  onReset: () => void;
}) {
  useLanguage();
  return (
    <Drawer open={open} onClose={onClose} title={t("Geavanceerde filters")}>
      <div className="form-grid single">
        <label className="field-shell">
          <span>{t("Opdrachtgever")}</span>
          <Input value={values.opdrachtgever} onChange={(event) => onChange({ opdrachtgever: event.target.value })} placeholder={t("Bijv. CWS Staalbouw")} />
        </label>
        <label className="field-shell">
          <span>{t("Executieklasse")}</span>
          <Select value={values.executionClass} onChange={(event) => onChange({ executionClass: event.target.value })}>
            <option value="all">{t("Alle uitvoeringsklassen")}</option>
            <option value="exc1">{t("EXC1")}</option>
            <option value="exc2">{t("EXC2")}</option>
            <option value="exc3">{t("EXC3")}</option>
            <option value="exc4">{t("EXC4")}</option>
          </Select>
        </label>
        <label className="field-shell">
          <span>{t("Status")}</span>
          <Select value={values.status} onChange={(event) => onChange({ status: event.target.value })}>
            <option value="all">{t("Alle statussen")}</option>
            <option value="concept">{t("Concept")}</option>
            <option value="in-uitvoering">{t("In uitvoering")}</option>
            <option value="in-controle">{t("In controle")}</option>
            <option value="gereed">{t("Gereed")}</option>
            <option value="geblokkeerd">{t("Geblokkeerd")}</option>
          </Select>
        </label>
      </div>

      <div className="drawer-footer-actions">
        <Button variant="secondary" onClick={onReset}>{t("Reset filters")}</Button>
        <Button onClick={onClose}>{t("Filters toepassen")}</Button>
      </div>
    </Drawer>
  );
}
