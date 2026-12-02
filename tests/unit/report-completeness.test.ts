import { describe, expect, it } from 'vitest';
import { reportCompleteness } from '@/features/ce-dossier/reportCompleteness';

describe('Canonical report completeness', () => {
  it('counts supported dossier requirements independently of inspection or presence percentages', () => {
    const result = reportCompleteness({
      score: 0,
      percentage: 0,
      requirements: [
        { key: 'project', label: 'Projectgegevens', satisfied: true },
        { key: 'inspections', label: 'Inspecties', satisfied: false, details: ['Las 1 niet beoordeeld', 'Las 2 niet beoordeeld'] },
        { key: 'wps', label: 'WPS / WPQR', satisfied: false, details: 'Bewijsdocument ontbreekt bij gekoppelde WPS' },
        { key: 'materials', label: 'Materialen', satisfied: false },
        { key: 'qualifications', label: 'Lasserkwalificaties', satisfied: false },
        { key: 'documents', label: 'Documenten', satisfied: true },
        { key: 'findings', label: 'Afwijkingen', satisfied: true },
      ],
    });
    expect(result).toMatchObject({ total: 7, satisfied: 3, percentage: 43 });
    expect(result.rows[0].status).toBe('Onderbouwd');
    expect(result.rows[1]).toMatchObject({ status: 'Aanvulling nodig', detail: 'Las 1 niet beoordeeld · Las 2 niet beoordeeld' });
    expect(result.rows[2].detail).toBe('Bewijsdocument ontbreekt bij gekoppelde WPS');
  });

  it('accepts only explicit booleans and preserves unknown requirements in the denominator', () => {
    const result = reportCompleteness({ requirements: [
      { key: 'confirmed', satisfied: true },
      { key: 'missing', satisfied: false },
      { key: 'text', satisfied: 'true' },
      { key: 'number', satisfied: 1 },
      { key: 'unknown' },
      null,
    ] });
    expect(result).toMatchObject({ total: 6, satisfied: 1, percentage: 17 });
    expect(result.rows.map((row) => row.status)).toEqual([
      'Onderbouwd', 'Aanvulling nodig', 'Niet vastgesteld',
      'Niet vastgesteld', 'Niet vastgesteld', 'Niet vastgesteld',
    ]);
  });

  it('does not promote a missing requirement into 100% by dropping its array entry', () => {
    const result = reportCompleteness({ requirements: [
      { key: 'project', label: 'Projectgegevens', satisfied: true },
      null,
    ] });
    expect(result).toMatchObject({ total: 2, satisfied: 1, percentage: 50 });
    expect(result.rows[1]).toMatchObject({
      label: 'Dossieronderdeel 2', status: 'Niet vastgesteld', satisfied: null,
    });
  });

  it.each([undefined, null, {}, { requirements: [] }, { requirements: null }, { requirements: {} }])(
    'does not invent a dossier percentage when requirements are unavailable: %j', (state) => {
      expect(reportCompleteness(state)).toEqual({ rows: [], total: 0, satisfied: 0, percentage: null });
    },
  );
});
