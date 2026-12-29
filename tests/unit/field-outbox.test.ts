import { describe, expect, it } from 'vitest';
import type { EvidenceInspectionRun } from '@/api/inspectionRuntime';
import { inspectionItems } from '@/features/welds/inspectionFormModel';
import {
  entryId, inspectionSource, revisionMatches, sameResult, applyEvidence, allEvidenceLinked, type PendingInspection,
} from '@/features/welds/offline/inspectionOutbox';

const run = {
  project_id: 'p', weld_id: 'w', template_id: 'vt', template_version: 1,
  sections: [{code: 'vt', items: [{code: 'one', result: 'conform', comment: 'ok', evidence_attachment_ids: []}]}],
  notes: 'Controle', persisted: false, revision: null,
} as unknown as EvidenceInspectionRun;
const entry: PendingInspection = {
  projectId: 'p', weldId: 'w', owner: 'first', id: entryId('first', 'p', 'w'), state: 'pending',
  label: 'W01', created: 1, stamp: 's1', source: inspectionSource(run), files: [],
  input: { results: inspectionItems(run), notes: 'Controle', remarks: 'Controle', expected_revision: null },
};

describe('local inspection reconciliation', () => {
  it('distinguishes workspace, project and weld even for non-numeric identifiers', () => {
    const ids = [['a','b/c','d'], ['a/b','c','d'], ['a','b','c/d'], ['other','b','c/d']];
    expect(new Set(ids.map(([owner,project,weld])=>entryId(owner,project,weld))).size).toBe(4);
  });
  it('accepts a new inspection only for the matching weld and unchanged template', () => {
    expect(revisionMatches(entry,run)).toBe(true);
    for(const delta of [{project_id:'other'},{weld_id:'other'},{template_version:2},{sections:[]},{persisted:true}]){
      expect(revisionMatches(entry,{...run,...delta} as EvidenceInspectionRun)).toBe(false);
    }
  });
  it('guards saved inspections with the original revision', () => {
    const edited = {...entry,input:{...entry.input,expected_revision:'v1'}};
    expect(revisionMatches(edited,{...run,revision:'v1',persisted:true})).toBe(true);
    expect(revisionMatches(edited,{...run,revision:'v2',persisted:true})).toBe(false);
  });
  it('recognises an accepted PUT after a lost response without ignoring changed notes or results', () => {
    const saved = {...run, persisted:true,revision:'v1'};
    expect(sameResult(entry,run)).toBe(false);
    expect(sameResult(entry,saved)).toBe(true);
    expect(sameResult(entry,{...saved,notes:'Anders'})).toBe(false);
    expect(sameResult({...entry,input:{...entry.input,results:[{...entry.input.results[0],comment:'Anders'}]}},saved)).toBe(false);
  });
  it('links each photo once and still requires the other attachments', () => {
    const ids = ['local-proof:a','local-proof:b'];
    const pending = {...entry, files:ids.map(id=>({id,file:new File(['test'],'test.jpg')})),
      input:{...entry.input,results:[{...entry.input.results[0],evidence_attachment_ids:ids}]}};
    const first = applyEvidence(pending, ids[0], ['101','101']);
    expect(allEvidenceLinked(first)).toBe(false);
    expect(first.files).toHaveLength(1);
    expect(first.input.results[0].evidence_attachment_ids).toEqual(['101',ids[1]]);
    const last = applyEvidence(first, ids[1], ['102']);
    expect(allEvidenceLinked(last)).toBe(true);
    expect(last.input.results[0].evidence_attachment_ids).toEqual(['101','102']);
    expect(sameResult(last,{...run,revision:'v1',persisted:true})).toBe(false);
    expect(pending.files).toHaveLength(2);
  });
});
