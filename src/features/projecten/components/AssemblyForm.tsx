import { t, useLanguage, getLocale } from '@/i18n';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { FormField } from '@/components/forms/FormField';
import { UploadDropzone } from '@/components/upload/UploadDropzone';

type AssemblyFormValues = {
  code: string;
  name: string;
  status: string;
  description?: string;
};

export function AssemblyForm({
  initial,
  onSubmit,
  isSubmitting,
}: {
  initial?: Partial<AssemblyFormValues>;
  onSubmit: (values: AssemblyFormValues, files: File[]) => Promise<void> | void;
  isSubmitting?: boolean;
}) {
  useLanguage();
  const [files, setFiles] = useState<File[]>([]);
  const { register, handleSubmit } = useForm<AssemblyFormValues>({
    defaultValues: {
      code: initial?.code || '',
      name: initial?.name || '',
      status: initial?.status || 'vrijgegeven',
      description: initial?.description || '',
    },
  });

  const totalSizeLabel = (() => {
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (!total) return t("Geen bestanden geselecteerd");
    return t("{value0} bestand(en) geselecteerd · {value1} MB", { value0: files.length, value1: (total / 1024 / 1024).toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) });
  })();

  return (
    <form className="form-grid" onSubmit={handleSubmit(async (values) => onSubmit(values, files))}>
      <div className="two-column-grid">
        <FormField label={t("Assembly code")}>
          <Input {...register('code')} />
        </FormField>
        <FormField label={t("Naam")}>
          <Input {...register('name')} />
        </FormField>
      </div>
      <div className="two-column-grid">
        <FormField label={t("Status")}>
          <Select {...register('status')}>
            <option value="vrijgegeven">{t("Vrijgegeven")}</option>
            <option value="in-productie">{t("In productie")}</option>
            <option value="in-controle">{t("In controle")}</option>
            <option value="concept">{t("Concept")}</option>
          </Select>
        </FormField>
        <FormField label={t("Omschrijving")}>
          <Input {...register('description')} />
        </FormField>
      </div>

      <div className="content-panel">
        <div className="section-title-row">
          <h3>{t("Documenten en foto's")}</h3>
        </div>
        <div className="list-subtle">{t("Voeg direct bewijsstukken toe aan deze assembly. Na opslaan worden ze gekoppeld binnen de projectcontext.")}</div>
        <UploadDropzone
          onFiles={(incoming) => setFiles((current) => [...current, ...incoming])}
          disabled={isSubmitting}
        />
        <div className="list-subtle">{totalSizeLabel}</div>
        {files.length ? (
          <div className="list-stack compact-list">
            {files.map((file, index) => (
              <div key={`${file.name}-${index}`} className="list-row">
                <div>
                  <strong>{file.name}</strong>
                  <div className="list-subtle">{file.type || t("Bestand")} · {(file.size / 1024 / 1024).toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{t(" MB")}</div>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setFiles((current) => current.filter((_, currentIndex) => currentIndex !== index))}
                  aria-label={t("Verwijder bestand")}
                >{t("×")}</button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="form-actions">
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? t("Opslaan...") : t("Assembly opslaan")}</Button>
      </div>
    </form>
  );
}
