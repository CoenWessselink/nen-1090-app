import type { LegalSet } from '../../src/api/legal';

// Synthetic contract data for controlled UI tests. No provider or legal approval proof.
export function legalFixture(version = '2026-12-03.1'): LegalSet {
  const base = `https://weldinspectpro.com/legal/versions/${version}/`;
  return {
    version, manifest_sha256: 'a'.repeat(64), manifest_url: `${base}manifest.json`,
    effective_at: '2026-12-03', validated: true, configured: true,
    documents: [
      ['terms', 'Algemene voorwaarden WeldInspectPro'], ['dpa', 'Verwerkersovereenkomst WeldInspectPro'],
      ['privacy', 'Privacyverklaring WeldInspectPro'], ['service', 'Dienstinformatie WeldInspectPro'],
    ].map(([id, title]) => ({ id, title, url: `${base}${id}.html`, sha256: 'b'.repeat(64), download_url: `${base}${id}.txt`, download_sha256: 'c'.repeat(64) })),
  };
}
