import { expect, it } from 'vitest';
import { projectBasis } from '@/features/mobile/projectNormDefaults';
import type { ProjectFormValues } from '@/types/forms';

const systems = ['EN_ISO', 'AWS', 'ASME', 'API', 'CUSTOM'].map(code => ({ code, name: code, id: 's-' + code }));
const profiles = ['EU_EXC1_BASIC','EU_EXC2_STANDARD','EU_EXC3_ADVANCED','EU_EXC4_CRITICAL'].map((code, index) => ({
  id: 'p' + index, name: code, code, norm_system_id: 's-EN_ISO',
  exc_class: 'EXC' + (index + 1), iso5817_level: 'from-catalogue-' + index,
}));
const templates = profiles.map((profile, index) => ({
  id: 't' + index, norm_profile_id: profile.id, is_active:true, is_default:true,
  exc_class: profile.exc_class, item_count: [14,37,61,77][index],
}));
const enabled = { system:true, profile:true, template:true };
const plan = (exc: string) => ({ execution_class:exc } as ProjectFormValues);
it.each(profiles)('matches a selected class and its active default without guessing levels for $code', (p) => {
  const basis = projectBasis(plan(p.exc_class), enabled, { systems, profiles }, templates);
  expect(basis.form).toMatchObject({ norm_system_id: 's-EN_ISO', norm_profile_id:p.id, iso5817_level:p.iso5817_level, inspection_template_id: templates[profiles.indexOf(p)].id });
  expect(basis.available).toHaveLength(1);
});
it('does not assume a class or fill a profile on a failed or incomplete read', () => {
  expect(projectBasis(plan(''),enabled,{ systems, profiles },templates).form.execution_class).toBe('');
  expect(projectBasis(plan(''),enabled,{ systems, profiles },templates).form.norm_profile_id).toBeFalsy();
  for (const [data, degraded] of [[undefined,false],[{systems,profiles},true]] as const) {
    expect(projectBasis(plan('EXC2'),enabled,data,templates,degraded).form.norm_profile_id).toBeFalsy();
  }
});
it('keeps existing and explicitly cleared fields, rejects cross-system and ambiguous defaults', () => {
  const prior={...plan('EXC3'), norm_system_id:'v1',norm_profile_id:'old',inspection_template_id:'custom',iso5817_level:'historic'};
  const manual = { system:false, profile:false, template:false };
  expect(projectBasis(prior,manual,{systems,profiles},templates).form).toEqual(prior);
  expect(projectBasis(plan('EXC3'),manual,{systems,profiles},templates).form.norm_system_id).toBe('');
  for (const options of [templates.concat({...templates[1],id:'copy'}),[{...templates[1], is_active:false}],[{...templates[1],item_count:0}], [{...templates[1],norm_profile_id:'other'}]]) {
    expect(projectBasis(plan('EXC2'),enabled,{systems,profiles},options).form.inspection_template_id).toBe('');
  }
  expect(projectBasis({...plan('EXC3'),norm_system_id:'s-AWS'},enabled,{systems,profiles},templates).form.norm_profile_id).toBeFalsy();
});
it('uses a single matching specialist profile, never a steel template, and leaves multiple AWS materials for selection', () => {
  const special = ['API','ASME','AWS','AWS'].map((code,i)=>({code:code+i,name:code,id:'ext'+i,norm_system_id:'s-'+code}));
  for (const p of special) {
    const basis=projectBasis({...plan('EXC2'),norm_system_id:p.norm_system_id},enabled,{systems,profiles:[...profiles,...special]},templates);
    expect(basis.form.norm_profile_id).toBe(p.name==='AWS'?'':p.id);
    expect(basis.form.inspection_template_id).toBe('');
    expect(basis.available).toHaveLength(0);
    expect(basis.form.iso5817_level).toBeFalsy();
  }
});
