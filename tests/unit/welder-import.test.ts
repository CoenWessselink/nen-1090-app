import { describe, expect, it } from 'vitest';
import {
  parseImportRows,
  buildWelderImportPreview,
} from '@/features/instellingen/components/MasterDataManager';
describe('welder import integrity', () => {
  it('keeps quoted separators, escaped quotes and multiline notes together', () => {
    const rows = parseImportRows(
      'Certificaatnummer,Lasser,Lasproces,Geldig tot,Opmerkingen\nC-1,"De Vries, Jan",135,31-12-2027,"Regel 1\nRegel ""twee"""',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('De Vries, Jan');
    expect(rows[0].notes).toBe('Regel 1\nRegel "twee"');
    const preview = buildWelderImportPreview('file.csv', rows, []);
    expect(preview.errors).toBe(0);
    expect(preview.items[0].payload.valid_until).toBe('2027-12-31');
  });
  it('does not overwrite a different certificate merely because the welder name matches', () => {
    const imported = [
      {
        certificate_no: 'NEW-CERT',
        name: 'Jan',
        process: '135',
        valid_until: '2027-01-01',
      },
    ];
    expect(
      buildWelderImportPreview('file.csv', imported, [
        {
          id: 'one',
          certificate_no: 'OLD-CERT',
          code: 'OLD-CERT',
          name: 'Jan',
        },
      ]).items[0].action,
    ).toBe('create');
  });
  it('flags impossible dates and duplicate certificates before any write', () => {
    const rows = [
      {
        certificate_no: 'C-1',
        name: 'Jan',
        process: '135',
        valid_until: '2027-02-31',
      },
      {
        certificate_no: 'C-1',
        name: 'Piet',
        process: '135',
        valid_until: '2027-01-01',
      },
    ];
    const preview = buildWelderImportPreview('file.csv', rows, []);
    expect(preview.errors).toBe(2);
    expect(preview.items.every((item) => item.action === 'error')).toBe(true);
  });
  it('rejects unfinished quoted CSV', () => {
    expect(() =>
      parseImportRows('Certificaatnummer,Lasser\nC-1,"unfinished'),
    ).toThrow('niet afgesloten');
  });
});
