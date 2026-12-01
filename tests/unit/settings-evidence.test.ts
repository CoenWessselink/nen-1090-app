import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMaterials, getInspectionTemplates } from '@/api/settings';
import { normalizeNormRuntime } from '@/api/normRuntime';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
afterEach(() => {
  vi.unstubAllGlobals();
  useSupportSessionStore.getState().clear();
});
describe('master-data source integrity', () => {
  it('does not turn a failing material source into an empty successful list', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"detail":"Unavailable"}', {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getMaterials()).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('does not invent templates from validation counts when the source fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{}', {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getInspectionTemplates()).rejects.toMatchObject({
      status: 500,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('keeps new inspection criteria unreviewed despite a legacy approved default', () => {
    const catalog = normalizeNormRuntime({
      success: true,
      templates: [
        {
          id: 't-1',
          code: 'CUSTOM',
          items: [
            {
              code: 'VISUAL',
              label: 'Visueel',
              default_status: 'conform',
              requires_photo: true,
              allow_na: false,
            },
          ],
        },
      ],
    });
    expect(catalog.templates[0].exc_class).toBe('');
    const items = catalog.templates[0].items as Record<string, unknown>[];
    expect(items[0]).toMatchObject({
      default_status: 'not_reviewed',
      requires_photo: true,
      allow_na: false,
    });
  });
  it('distinguishes an empty catalog from a malformed or degraded response', () => {
    expect(
      normalizeNormRuntime({ success: true, templates: [] }).templates,
    ).toEqual([]);
    expect(() => normalizeNormRuntime({})).toThrow();
    expect(() =>
      normalizeNormRuntime({ success: true, templates: [], degraded: true }),
    ).toThrow();
  });
  it('keeps global templates locked and missing source details unknown', () => {
    const catalog = normalizeNormRuntime({
      success: true,
      templates: [
        {
          id: 'standard',
          code: 'STANDARD',
          tenant_id: null,
          is_locked: false,
          items: [{ code: 'CHECK', label: 'Controle' }],
        },
      ],
    });
    expect(catalog.templates[0]).toMatchObject({
      is_locked: true,
      version: null,
      norm: '',
      exc_class: '',
    });
    expect(
      (catalog.templates[0].items as Record<string, unknown>[])[0],
    ).toMatchObject({ norm_reference: '', allow_na: false });
  });
  it('rejects missing criterion identities instead of inventing checks', () => {
    expect(() =>
      normalizeNormRuntime({
        success: true,
        templates: [{ id: 't', items: [{ label: 'Zonder broncode' }] }],
      }),
    ).toThrow(/criteriumcode/);
  });
});
