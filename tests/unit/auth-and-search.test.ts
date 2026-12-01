import { describe, expect, it } from 'vitest';
import { normalizeAuthRedirectTarget } from '@/features/auth/auth-utils';
import { validatePassword } from '@/features/auth/PasswordPage';
import { searchTarget } from '@/components/search/searchTargets';

describe('login return path', () => {
  it.each([
    'https://outside.invalid',
    '//outside.invalid',
    '/\\outside.invalid',
    '/%5coutside.invalid',
    '/a%0d%0aLocation:outside',
    '/lo\ngin',
    '/login',
    '/logout',
  ])('rejects unsafe or looping target %s', (target) => {
    expect(normalizeAuthRedirectTarget(target)).toBe('/dashboard');
  });
  it('preserves the requested project, filters and anchor', () => {
    expect(
      normalizeAuthRedirectTarget('/projecten/p-4/lassen?status=open#las-2'),
    ).toBe('/projecten/p-4/lassen?status=open#las-2');
  });
});
describe('password form contract', () => {
  it.each([
    'short1!',
    'alllowercase1!',
    'ALLUPPERCASE1!',
    'MissingNumber!',
    'MissingSymbol123',
  ])('rejects an incomplete password %s', (password) => {
    expect(validatePassword(password, password)).toBeTruthy();
  });
  it('requires confirmation and accepts all requirements', () => {
    expect(validatePassword('ExamplePass123!', 'Different123!')).toContain(
      'niet overeen',
    );
    expect(validatePassword('ExamplePass123!', 'ExamplePass123!')).toBeNull();
  });
});
describe('search destinations', () => {
  it('opens the actual weld and document inside their project', () => {
    expect(searchTarget('welds', { id: 'w-5', project_id: 'p-3' })).toBe(
      '/projecten/p-3/lassen/w-5/inspectie',
    );
    expect(searchTarget('documents', { id: 'd-2', project_id: 'p-3' })).toBe(
      '/projecten/p-3/documenten/d-2/viewer',
    );
    expect(
      searchTarget('inspections', {
        id: 'i-1',
        weld_id: 'w-5',
        project_id: 'p-3',
      }),
    ).toBe('/projecten/p-3/lassen/w-5/inspectie');
  });
  it('does not pretend a result has a usable destination without context', () => {
    expect(searchTarget('welds', { id: 'w-5' })).toBeNull();
    expect(
      searchTarget('inspections', { id: 'i-1', project_id: 'p-3' }),
    ).toBeNull();
  });
});
