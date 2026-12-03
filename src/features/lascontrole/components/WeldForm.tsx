import { t, useLanguage, getLocale } from '@/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { FormField } from '@/components/forms/FormField';
import { UploadDropzone } from '@/components/upload/UploadDropzone';
import { useAssemblies } from '@/hooks/useAssemblies';
import { useProjects } from '@/hooks/useProjects';
import { useInspectionTemplates, useMaterials, useProcesses, useWeldCoordinators, useWelders, useWps } from '@/hooks/useSettings';
import type { WeldFormValues } from '@/types/forms';

const schema = z.object({
  project_id: z.string().min(1, 'Project is verplicht'),
  weld_number: z.string().min(1, 'Lasnummer is verplicht'),
  assembly_id: z.string().optional(),
  wps_id: z.string().optional(),
  welder_name: z.string().optional(),
  process: z.string().optional(),
  material: z.string().optional(),
  location: z.string().min(1, 'Locatie is verplicht'),
  status: z.enum(['conform', 'defect', 'gerepareerd']),
  execution_class: z.enum(['', 'EXC1', 'EXC2', 'EXC3', 'EXC4']).optional(),
  template_id: z.string().optional(),
  coordinator_id: z.string().optional(),
});

function optionLabel(row: Record<string, unknown>, keys: string[], fallback: string) {
  for (const key of keys) {
    const value = String(row[key] || '').trim();
    if (value) return value;
  }
  return fallback;
}

export function WeldForm({
  initial,
  defaultProjectId,
  submitLabel,
  onSubmit,
  isSubmitting,
}: {
  initial?: Partial<WeldFormValues>;
  defaultProjectId?: string;
  submitLabel?: string;
  onSubmit: (values: WeldFormValues, files: File[]) => Promise<void> | void;
  isSubmitting?: boolean;
}) {
  useLanguage();
  const [files, setFiles] = useState<File[]>([]);
  const projectId = defaultProjectId || initial?.project_id || '';
  const projectLocked = Boolean(defaultProjectId);
  const projects = useProjects({ page: 1, limit: 200 });
  const assemblies = useAssemblies(projectId, { limit: 200, sort: 'code' });
  const wps = useWps();
  const welders = useWelders();
  const materials = useMaterials();
  const processes = useProcesses();
  const coordinators = useWeldCoordinators();
  const templates = useInspectionTemplates();

  const projectRows = useMemo(() => projects.data?.items || [], [projects.data]);
  const assemblyRows = useMemo(() => assemblies.data?.items || [], [assemblies.data]);
  const wpsRows = useMemo(() => wps.data?.items || [], [wps.data]);
  const welderRows = useMemo(() => welders.data?.items || [], [welders.data]);
  const materialRows = useMemo(() => materials.data?.items || [], [materials.data]);
  const processRows = useMemo(() => processes.data?.items || [], [processes.data]);
  const templateRows = useMemo(() => templates.data?.items || [], [templates.data]);
  const coordinatorRows = useMemo(() => coordinators.data?.items || [], [coordinators.data]);
  const activeProject = useMemo(() => projectRows.find((project) => String(project.id) === String(projectId)), [projectRows, projectId]);
  const projectExecutionClass = String(initial?.execution_class || activeProject?.execution_class || '').trim();
  const projectTemplateId = String(initial?.template_id || activeProject?.default_template_id || '').trim();

  const filteredTemplateRows = useMemo(() => {
    if (!projectExecutionClass) return templateRows;
    return templateRows.filter((row) => String(row.execution_class || row.exc_class || '').trim() === projectExecutionClass);
  }, [projectExecutionClass, templateRows]);

  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<WeldFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      project_id: initial?.project_id || defaultProjectId || (projectId ? String(projectId) : ''),
      weld_number: initial?.weld_number || '',
      assembly_id: initial?.assembly_id || '',
      wps_id: initial?.wps_id || '',
      welder_name: initial?.welder_name || '',
      process: initial?.process || '135',
      material: initial?.material || '',
      location: initial?.location || '',
      status: initial?.status || 'conform',
      execution_class: (initial?.execution_class || projectExecutionClass || '') as WeldFormValues['execution_class'],
      template_id: initial?.template_id || projectTemplateId || '',
    },
  });

  useEffect(() => {
    reset({
      project_id: initial?.project_id || defaultProjectId || (projectId ? String(projectId) : ''),
      weld_number: initial?.weld_number || '',
      assembly_id: initial?.assembly_id || '',
      wps_id: initial?.wps_id || '',
      welder_name: initial?.welder_name || '',
      process: initial?.process || '135',
      material: initial?.material || '',
      location: initial?.location || '',
      status: initial?.status || 'conform',
      execution_class: (initial?.execution_class || projectExecutionClass || '') as WeldFormValues['execution_class'],
      template_id: initial?.template_id || projectTemplateId || '',
    });
  }, [defaultProjectId, initial, projectExecutionClass, projectId, projectTemplateId, reset]);

  const selectedExecutionClass = watch('execution_class');

  useEffect(() => {
    if (!selectedExecutionClass || !filteredTemplateRows.length) return;
    const currentTemplate = watch('template_id');
    if (currentTemplate) return;
    const exact = filteredTemplateRows.find((row) => String(row.id) === String(projectTemplateId));
    const fallback = exact || filteredTemplateRows[0];
    if (fallback?.id) setValue('template_id', String(fallback.id));
  }, [filteredTemplateRows, projectTemplateId, selectedExecutionClass, setValue, watch]);

  const totalSizeLabel = (() => {
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (!total) return t("Geen bijlagen geselecteerd");
    return t("{value0} bestand(en) geselecteerd · {value1} MB", { value0: files.length, value1: (total / 1024 / 1024).toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) });
  })();

  return (
    <form className="form-grid" onSubmit={handleSubmit(async (values) => onSubmit(values, files))}>
      <div className="two-column-grid">
        <FormField label={t("Project")} error={errors.project_id?.message}>
          {projectLocked ? (
            <div className="state-box">
              <strong>{activeProject ? String(activeProject.projectnummer || activeProject.name || activeProject.id) : t("Project {value0}", { value0: projectId })}</strong>
              <div className="list-subtle">{t("Nieuwe lassen worden direct in deze projectcontext opgeslagen.")}</div>
              <input type="hidden" value={projectId} {...register('project_id')} />
            </div>
          ) : (
            <Select {...register('project_id')}>
              <option value="">{t("Selecteer project")}</option>
              {projectRows.map((project) => <option key={String(project.id)} value={String(project.id)}>{project.projectnummer || project.name || project.id}</option>)}
            </Select>
          )}
        </FormField>
        <FormField label={t("Lasnummer")} error={errors.weld_number?.message}>
          <Input {...register('weld_number')} placeholder={t("Bijv. LAS-001")} />
        </FormField>
      </div>
      <div className="two-column-grid">
        <FormField label={t("Assembly")} error={errors.assembly_id?.message}>
          <Select {...register('assembly_id')}>
            <option value="">{t("Niet gekoppeld")}</option>
            {assemblyRows.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {optionLabel(row as Record<string, unknown>, ['code', 'name'], t("Assembly {value0}", { value0: String(row.id) }))}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={t("WPS")} error={errors.wps_id?.message}>
          <Select {...register('wps_id')}>
            <option value="">{t("Selecteer WPS")}</option>
            {wpsRows.map((row) => <option key={String(row.id)} value={String(row.code || row.id)}>{String(row.code || row.name || row.id)}</option>)}
          </Select>
        </FormField>
      </div>
      <div className="two-column-grid">
        <FormField label={t("Lasser")} error={errors.welder_name?.message}>
          <Select {...register('welder_name')}>
            <option value="">{t("Selecteer lasser")}</option>
            {welderRows.map((row) => <option key={String(row.id)} value={String(row.name || row.code || row.id)}>{String(row.name || row.code || row.id)}</option>)}
          </Select>
        </FormField>
        <FormField label={t("Lascoördinator")} error={errors.coordinator_id?.message}>
          <Select {...register('coordinator_id')}>
            <option value="">{t("Selecteer lascoördinator")}</option>
            {coordinatorRows.map((row) => (
              <option key={String(row.id || row.code || '')} value={String(row.id || '')}>
                {optionLabel(row, ['name', 'code'], t("Lascoördinator"))}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label={t("Proces")} error={errors.process?.message}>
          <Select {...register('process')}>
            {(processRows.length ? processRows : [{ value: '135', label: t("135 (MAG)") }, { value: '111', label: t("111 (BMBE)") }, { value: '141', label: t("141 (TIG)") }]).map((row) => (
              <option key={String((row as Record<string, unknown>).value || (row as Record<string, unknown>).code || '')} value={String((row as Record<string, unknown>).value || (row as Record<string, unknown>).code || '')}>
                {String((row as Record<string, unknown>).label || (row as Record<string, unknown>).title || (row as Record<string, unknown>).code || '')}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <div className="two-column-grid">
        <FormField label={t("Materiaal")} error={errors.material?.message}>
          <Select {...register('material')}>
            <option value="">{t("Selecteer materiaal")}</option>
            {materialRows.map((row) => <option key={String(row.id || row.code || '')} value={String(row.code || row.title || row.id || '')}>{String(row.code || row.title || row.id || '')}</option>)}
          </Select>
        </FormField>
        <FormField label={t("Executieklasse")} error={errors.execution_class?.message}>
          <Select {...register('execution_class')}>
            <option value="">{t("Overnemen van project")}</option>
            <option value="EXC1">{t("EXC1")}</option>
            <option value="EXC2">{t("EXC2")}</option>
            <option value="EXC3">{t("EXC3")}</option>
            <option value="EXC4">{t("EXC4")}</option>
          </Select>
        </FormField>
        <FormField label={t("Inspectietemplate")} error={errors.template_id?.message}>
          <Select {...register('template_id')}>
            <option value="">{t("Automatisch kiezen")}</option>
            {filteredTemplateRows.map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.name || row.code || row.id)}</option>)}
          </Select>
        </FormField>
      </div>
      <div className="two-column-grid">
        <FormField label={t("Locatie")} error={errors.location?.message}>
          <Input {...register('location')} placeholder={t("Bijv. Hal A / spant 3")} />
        </FormField>
        <FormField label={t("Status")} error={errors.status?.message}>
          <Select {...register('status')}>
            <option value="conform">{t("Conform")}</option>
            <option value="defect">{t("Defect")}</option>
            <option value="gerepareerd">{t("Gerepareerd")}</option>
          </Select>
        </FormField>
      </div>

      <div className="content-panel">
        <div className="section-title-row">
          <h3>{t("Foto's en documenten")}</h3>
        </div>
        <div className="list-subtle">{t("Voeg direct foto's, keuringsbladen of andere bewijsstukken toe aan deze las.")}</div>
        <UploadDropzone onFiles={(incoming) => setFiles((current) => [...current, ...incoming])} disabled={isSubmitting} />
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
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? t("Opslaan...") : (submitLabel || t("Las opslaan"))}</Button>
      </div>
    </form>
  );
}
