import type { NormProfile, NormSystem } from '@/api/norms';
import type { ProjectFormValues } from '@/types/forms';

export type NormDefaults = { system: boolean; profile: boolean; template: boolean };
type Template = Record<string, unknown>;
type Profile = NormProfile & { norm_system_id?: string; system_code?: string; default_for_exc?: boolean };
export type NormInputs = { systems: NormSystem[]; profiles: Profile[] };
const steel: Record<string, string> = {
  EXC1: 'EU_EXC1_BASIC', EXC2: 'EU_EXC2_STANDARD',
  EXC3: 'EU_EXC3_ADVANCED', EXC4: 'EU_EXC4_CRITICAL',
};

function only<T>(choices: T[]) {
  return choices.length === 1 ? choices[0] : undefined;
}
function belongsTo(row: Template, profile: Profile) {
  if (row.norm_profile_id) return row.norm_profile_id === profile.id;
  return row.profile_code === profile.code;
}

// Resolve late-arriving data at render time. Never create IDs from an EXC,
// infer a design class or reapply a suggestion after a manual clear.
export function projectBasis(input: ProjectFormValues, automatic: NormDefaults,
  catalogue: NormInputs | undefined, templates: Template[], degraded = false) {
  const systems = catalogue?.systems.filter(item => item.is_active !== false) || [];
  const all = catalogue?.profiles.filter(item => item.is_active !== false) || [];
  const system = automatic.system && !input.norm_system_id && !degraded
    ? only(systems.filter(item => item.code === 'EN_ISO'))
    : systems.find(item => item.id === input.norm_system_id);
  const profiles = all.filter(item => !system || (item.norm_system_id
    ? item.norm_system_id === system.id : item.system_code === system.code));
  const exc = input.execution_class;
  let profile = all.find(row => row.id === input.norm_profile_id);
  if (!input.norm_profile_id && automatic.profile && system && !degraded) {
    if (system.code === 'EN_ISO' && steel[exc]) {
      const match = profiles.filter(row => row.exc_class === exc);
      const preferred = match.filter(row => row.default_for_exc === true);
      profile = only(preferred.length ? preferred : match.filter(row => row.code === steel[exc]));
    } else if (['AWS', 'ASME', 'API'].includes(system.code)) {
      profile = only(profiles.filter(row => !row.exc_class || row.exc_class === exc));
    }
  }
  const available = templates.filter(row => row.is_active !== false &&
    (profile ? belongsTo(row, profile) : !system ||
      (row.norm_system_id ? row.norm_system_id === system.id :
        row.norm_profile_id ? profiles.some(candidate => belongsTo(row, candidate)) :
        !row.profile_code || row.profile_code === row.code || profiles.some(candidate => belongsTo(row, candidate)))) &&
    (!exc || !row.exc_class || row.exc_class === exc));
  const defaults = available.filter(row => row.is_default === true && row.id &&
    (!row.template_type || row.template_type === 'weld') && Number(row.item_count) > 0);
  const proposed = automatic.template && profile && !input.inspection_template_id && !degraded
    ? only(defaults) : undefined;
  const form: ProjectFormValues = {
    ...input,
    norm_system_id: input.norm_system_id || system?.id || '',
    norm_profile_id: input.norm_profile_id || '',
    ...(profile && !input.norm_profile_id ? {
      norm_profile_id: profile.id,
      iso3834_level: profile.iso3834_level || '', iso5817_level: profile.iso5817_level || '',
    } : {}),
    inspection_template_id: input.inspection_template_id || String(proposed?.id || ''),
  };
  return { form, systems, profiles, available, system, profile,
    suggested: Boolean(proposed || (profile && !input.norm_profile_id)) };
}
