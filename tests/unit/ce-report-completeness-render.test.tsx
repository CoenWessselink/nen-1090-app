import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CeReportPrintPage } from '@/features/ce-dossier/CeReportPrintPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { setLanguage } from '@/i18n/language';
import contract from '../fixtures/dossier-review-language.json';

const api = vi.hoisted(() => ({ aggregate: vi.fn(), company: vi.fn(), review: vi.fn() }));
vi.mock('@/api/ceAggregateApi', () => ({ fetchCeAggregate: api.aggregate }));
vi.mock('@/api/settings', () => ({ getCompanySettings: api.company }));
vi.mock('@/api/workflow', () => ({ getDossierReview: api.review }));
vi.mock('@/app/session/SessionContext', () => ({ useSession: () => ({ user: { email: 'inspector@example.test' } }) }));
vi.mock('@/lib/ce-report-print-autostart', () => ({ startCeReportPrintWhenReady: vi.fn(async () => false) }));

const hash = 'a'.repeat(64);
const requirements = [
  { key: 'project', label: 'Projectgegevens', satisfied: true, details: ['Projectbasis vastgelegd'] },
  { key: 'inspections', label: 'Inspecties en controlebasis', satisfied: false, details: ['2 lassen hebben nog geen volledige conforme inspectie'] },
  { key: 'wps', label: 'WPS / WPQR', satisfied: false, details: ['Gekoppelde WPS mist een opgeslagen bewijsdocument'] },
  { key: 'materials', label: 'Materialen', satisfied: false, details: ['Materiaal mist een opgeslagen bewijsdocument'] },
  { key: 'qualifications', label: 'Lasserkwalificaties', satisfied: false, details: ['Kwalificatiebewijs ontbreekt'] },
  { key: 'documents', label: 'Documenten en geldigheid', satisfied: true, details: ['Projectdocumenten aanwezig'] },
  { key: 'findings', label: 'Afwijkingen en herinspecties', satisfied: true, details: ['Geen open afwijkingen'] },
];

function fixture() {
  const review = {
    project_id: 'p', revision: hash, source_hash: hash, status: 'draft',
    requirements: structuredClone(requirements), blockers: [],
    latest_review: null, release: null,
  };
  const aggregate = {
    project: { id: 'p', name: 'Testfinal', code: '1000', execution_class: 'EXC3' },
    source_hash: hash,
    // The independently fetched review is authoritative after source-hash validation.
    review_state: { ...review, requirements: requirements.map((row) => ({ ...row, satisfied: false })) },
    welds: [{ id: 'w1', weld_no: 'Las 1' }, { id: 'w2', weld_no: 'Las 2' }],
    inspections: [],
    materials: [{ id: 'm', code: 'MAT-1', status: 'linked_unreviewed' }],
    wps: [{ id: 'wps', code: 'WPS-1', status: 'linked_unreviewed' }],
    welders: [{ id: 'welder', name: 'Gekoppelde lasser', status: 'linked_unreviewed' }],
    attachments: [
      { id: 'photo1', filename: 'project.png', mime_type: 'image/png', scope_type: 'project', scope_id: 'p' },
      { id: 'photo2', filename: 'weld.png', mime_type: 'image/png', scope_type: 'weld', scope_id: 'w2' },
    ],
    completeness: { percentage: 0, checks: [{ label: 'Welds present', ok: true }] },
    status: { label: 'Concept' },
  };
  return { review, aggregate };
}

function showReport() {
  return render(<MemoryRouter initialEntries={['/projecten/p/ce-report']}>
    <Routes><Route path='/projecten/:projectId/ce-report' element={<CeReportPrintPage />} /></Routes>
  </MemoryRouter>);
}

beforeEach(() => {
  api.aggregate.mockReset(); api.company.mockReset(); api.review.mockReset();
  const { aggregate, review } = fixture();
  api.aggregate.mockResolvedValue(aggregate);
  api.review.mockResolvedValue(review);
  api.company.mockResolvedValue({ company_name: 'Testbedrijf' });
  useSupportSessionStore.getState().clear();
  document.documentElement.removeAttribute('data-ce-report-ready');
  document.documentElement.removeAttribute('data-ce-report-blocked');
  // Rendering semantics are tested here; asset readiness has its own existing tests.
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  vi.spyOn(window, 'print').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  act(() => setLanguage('nl', false));
});

it('supplies the canonical print title from actual project and client fields with the captured Amsterdam date', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T23:30:00Z'));
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({
    ...aggregate,
    attachments: [],
    project: { ...aggregate.project, name: 'Écluses Nord', client_name: 'Müller & Fils', code: 'WRONG-42' },
  });
  api.company.mockResolvedValue({ company_name: 'Fabricant A' });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const root = container.querySelector('.rpt-page-wrap');
  expect(root).toHaveAttribute('data-ce-report-pdf-title', 'Écluses Nord-Müller & Fils-02-12-2026-Concept-NL-vaaaaaaaaaa-Volledig');
  expect(within(container.querySelector('.rpt-cover') as HTMLElement)
    .getByRole('row', { name: /^Bedrijf \/ fabrikant/ })).toHaveTextContent('Fabricant A');

  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
  fireEvent.click(screen.getByRole('button', { name: /Concept afdrukken/ }));
  // jsdom does not fetch SVGs. Printing must wait for the real report logo.
  const logos = container.querySelectorAll('img[src="/weldinspect-logo.svg"]');
  expect(logos).toHaveLength(container.querySelectorAll('.rpt-page').length);
  expect(window.print).not.toHaveBeenCalled();
  logos.forEach(logo => fireEvent.load(logo));
  await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
  expect(root).toHaveAttribute('data-ce-report-pdf-title', 'Écluses Nord-Müller & Fils-02-12-2026-Concept-NL-vaaaaaaaaaa-Volledig');
  expect(within(container.querySelector('#audit-trail') as HTMLElement)
    .getByRole('row', { name: /^Aangemaakt op/ })).toHaveTextContent('2026-12-01T23:30:00.000Z');
});

it('renders canonical 3/7 and 43% in the actual preview while inspections remain 0/2 and the dossier stays Concept', async () => {
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const chapter = within(container.querySelector('#dossier-checklist') as HTMLElement);
  expect(chapter.getByText('43%')).toBeVisible();
  expect(chapter.getByText(/3 van 7 onderbouwd/)).toBeVisible();
  const renderedRows = chapter.getAllByRole('row');
  const canonicalRows = requirements.map((requirement) => {
    const row = renderedRows.find((candidate) => within(candidate).queryByRole('cell', { name: requirement.label, exact: true }));
    expect(row).toBeDefined();
    expect(within(row!).getByRole('cell', { name: requirement.satisfied ? 'Onderbouwd' : 'Aanvulling nodig', exact: true })).toBeVisible();
    expect(row).toHaveTextContent(requirement.details[0]);
    return row;
  });
  expect(new Set(canonicalRows).size).toBe(7);
  expect(chapter.queryByText('WPS references', { exact: true })).not.toBeInTheDocument();
  expect(within(container.querySelector('.rpt-cover') as HTMLElement).getByText('43%')).toBeVisible();
  const summary = within(container.querySelector('#project-summary') as HTMLElement);
  expect(summary.getAllByText('43%')).toHaveLength(2);
  expect(summary.getByText(/3 van 7 onderbouwd/)).toBeVisible();
  expect(summary.getByText('Beoordeelde lassen').parentElement).toHaveTextContent('0/2');
  expect(screen.getByRole('button', { name: /Concept afdrukken/ })).toBeEnabled();
  expect(chapter.queryByText(/Compliant|In control|Qualified/i)).not.toBeInTheDocument();
});

it.each([{}, null])('does not use the project customer as manufacturer when the company profile is empty: %j', async (company) => {
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({ ...aggregate, project: { ...aggregate.project, client_name: 'Klant B' } });
  api.company.mockResolvedValue(company);
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const cover = within(container.querySelector('.rpt-cover') as HTMLElement);
  expect(cover.getByRole('row', { name: /^Opdrachtgever \/ bedrijf/ })).toHaveTextContent('Klant B');
  for (const row of screen.getAllByRole('row', { name: /^Bedrijf \/ fabrikant/ })) {
    expect(within(row).getByRole('cell', { name: 'Niet vastgelegd', exact: true })).toBeVisible();
    expect(row).not.toHaveTextContent('Klant B');
  }
});

it('keeps the recorded manufacturer separate from the project customer', async () => {
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({ ...aggregate, project: { ...aggregate.project, client_name: 'Klant B' } });
  api.company.mockResolvedValue({ company_name: 'Bedrijf A' });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const cover = within(container.querySelector('.rpt-cover') as HTMLElement);
  expect(cover.getByRole('row', { name: /^Opdrachtgever \/ bedrijf/ })).toHaveTextContent('Klant B');
  for (const row of screen.getAllByRole('row', { name: /^Bedrijf \/ fabrikant/ })) {
    expect(within(row).getByRole('cell', { name: 'Bedrijf A', exact: true })).toBeVisible();
    expect(row).not.toHaveTextContent('Klant B');
  }
});

it('does not invent a project customer from the recorded manufacturer', async () => {
  api.company.mockResolvedValue({ company_name: 'Bedrijf A' });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const cover = within(container.querySelector('.rpt-cover') as HTMLElement);
  const customer = cover.getByRole('row', { name: /^Opdrachtgever \/ bedrijf/ });
  expect(within(customer).getByRole('cell', { name: '—', exact: true })).toBeVisible();
  expect(customer).not.toHaveTextContent('Bedrijf A');
  expect(cover.getByRole('row', { name: /^Bedrijf \/ fabrikant/ })).toHaveTextContent('Bedrijf A');
});

it.each([undefined, []])('shows unknown dossier completeness when canonical requirements are missing or empty: %j', async (value) => {
  const { review } = fixture();
  api.review.mockResolvedValue({ ...review, requirements: value });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const chapter = within(container.querySelector('#dossier-checklist') as HTMLElement);
  expect(chapter.getByText('Niet vastgesteld', { exact: true })).toBeVisible();
  expect(chapter.getByText(/geen beoordeelbare dossieronderdelen aangeleverd/)).toBeVisible();
  expect(chapter.queryByText('0%', { exact: true })).not.toBeInTheDocument();
  expect(chapter.queryByText('100%', { exact: true })).not.toBeInTheDocument();
});

it('keeps 7/7 and 100% as dossier evidence, without turning them into a formal release', async () => {
  const { review } = fixture();
  api.review.mockResolvedValue({ ...review, requirements: requirements.map((row) => ({ ...row, satisfied: true })) });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const chapter = within(container.querySelector('#dossier-checklist') as HTMLElement);
  expect(chapter.getByText('100%', { exact: true })).toBeVisible();
  expect(chapter.getByText(/7 van 7 onderbouwd/)).toBeVisible();
  expect(screen.getByRole('button', { name: /Concept afdrukken/ })).toBeEnabled();
  const audit = within(container.querySelector('#audit-trail') as HTMLElement);
  expect(audit.getByRole('row', { name: /Vrijgegeven door/ })).toHaveTextContent('Niet vrijgegeven');
});

it('still blocks the report and printing when the review belongs to a different source hash', async () => {
  const { review } = fixture();
  api.review.mockResolvedValue({ ...review, source_hash: 'b'.repeat(64) });
  const { container } = showReport();
  expect(await screen.findByRole('alert')).toHaveTextContent('De bron is gewijzigd of de rapporthash ontbreekt');
  expect(container.querySelector('.rpt-page-wrap')).toBeNull();
  expect(document.documentElement).toHaveAttribute('data-ce-report-blocked', '1');
  expect(screen.queryByRole('button', { name: /afdrukken/i })).not.toBeInTheDocument();
  expect(window.print).not.toHaveBeenCalled();
});

it.each(['nl', 'de', 'en'] as const)('renders canonical review labels and separate system details in the %s print checklist', async language => {
  const { review, aggregate } = fixture();
  const blockers = contract.blockers.filter(row => ['NO_WELDS', 'INSPECTION_TEMPLATE_MISSING'].includes(row.code));
  const rows = contract.requirements.map(({ key, label }) => ({
    key, label, satisfied: key !== 'inspections',
    details: key === 'inspections' ? blockers.map(row => row.message)
      : [key === 'findings' ? contract.satisfied_findings_detail.message : contract.satisfied_detail.message],
  }));
  api.aggregate.mockResolvedValue({ ...aggregate, attachments: [] });
  api.review.mockResolvedValue({ ...review, requirements: rows, blockers });
  setLanguage(language, false);
  const { container } = showReport();
  await waitFor(() => expect(container.querySelector('#dossier-checklist')).not.toBeNull());
  const chapter = within(container.querySelector('#dossier-checklist') as HTMLElement);
  for (const row of contract.requirements) expect(chapter.getByRole('cell', { name: row.expected[language], exact: true })).toBeVisible();
  expect(chapter.getByRole('cell', { name: blockers.map(row => row.expected[language]).join(' · '), exact: true })).toBeVisible();
  expect(chapter.getByText(contract.satisfied_findings_detail.expected[language])).toBeVisible();
  expect(chapter.getByText('86%', { exact: true })).toBeVisible();
});

it('rederives the print checklist on language change while preserving customer findings and unknown rows', async () => {
  const { review, aggregate } = fixture();
  const system = contract.blockers.find(row => row.code === 'NO_WELDS')!;
  const blockers = [system, { code: 'OPEN_NONCONFORMITY', section: 'findings', message: '  Projectgegevens\n' }];
  const rows = [
    { key: 'inspections', label: 'Inspecties en controlebasis', satisfied: false, details: [system.message] },
    { key: 'findings', label: 'Afwijkingen en herinspecties', satisfied: false, details: ['  Projectgegevens\n'] },
    { key: 'customer-section', label: 'Materialen', satisfied: 'true', details: ['Er zijn geen lassen in dit dossier geregistreerd.'] },
  ];
  api.aggregate.mockResolvedValue({ ...aggregate, attachments: [] });
  api.review.mockResolvedValue({ ...review, requirements: rows, blockers });
  setLanguage('de', false);
  const { container } = showReport();
  await screen.findByText(system.expected.de);
  const section = container.querySelector('#dossier-checklist') as HTMLElement;
  const cells = within(section).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell'));
  expect(cells[1][2].textContent).toBe('  Projectgegevens\n');
  expect(cells[2][0].textContent).toBe('Materialen');
  expect(cells[2][2].textContent).toBe('Er zijn geen lassen in dit dossier geregistreerd.');
  act(() => setLanguage('en', false));
  expect(within(section).getByRole('cell', { name: 'Inspections and inspection basis', exact: true })).toBeVisible();
  expect(within(section).getByRole('cell', { name: system.expected.en, exact: true })).toBeVisible();
  expect(cells[1][2].textContent).toBe('  Projectgegevens\n');
  expect(cells[2][0].textContent).toBe('Materialen');
  expect(within(section).getByText('0%', { exact: true })).toBeVisible();
  expect(cells[2][1]).toHaveTextContent('Not established');
  expect(api.review).toHaveBeenCalledTimes(1);
  expect(api.aggregate).toHaveBeenCalledTimes(1);
  expect(window.print).not.toHaveBeenCalled();
});

it.each([
  { name: 'recorded profile', project: { iso3834_level: 'ISO 3834-3', acceptance_level: 'C', acceptance_class: null }, norm: 'ISO 3834-3', acceptance: 'C' },
  { name: 'explicit acceptance override', project: { iso3834_level: 'ISO 3834-4', acceptance_level: 'B', acceptance_class: 'B', iso5817_level: 'B' }, norm: 'ISO 3834-4', acceptance: 'B' },
  { name: 'explicit class without the projected field', project: { iso3834_level: 'ISO 3834-3', acceptance_class: 'B' }, norm: 'ISO 3834-3', acceptance: 'B' },
  { name: 'no recorded selection', project: {}, norm: 'ISO 3834', acceptance: 'Niet vastgelegd in de projectbron' },
  { name: 'null selection', project: { iso3834_level: null, acceptance_level: null, acceptance_class: null }, norm: 'ISO 3834', acceptance: 'Niet vastgelegd in de projectbron' },
  { name: 'empty selection', project: { iso3834_level: '' }, norm: 'ISO 3834', acceptance: 'Niet vastgelegd in de projectbron' },
  { name: 'whitespace selection', project: { iso3834_level: ' \n ' }, norm: 'ISO 3834', acceptance: 'Niet vastgelegd in de projectbron' },
])('uses the canonical project basis in the print report: $name', async ({ project, norm, acceptance }) => {
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({ ...aggregate, attachments: [], project: { ...aggregate.project, ...project } });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '2. Normverwijzingen' });
  const standards = within(container.querySelector('#applicable-standards') as HTMLElement);
  expect(standards.getByRole('cell', { name: norm, exact: true })).toBeVisible();
  expect(standards.queryByText('ISO 3834-2', { exact: true })).not.toBeInTheDocument();
  const basis = within(container.querySelector('.rpt-cover') as HTMLElement);
  const acceptanceRow = basis.getByRole('cell', { name: 'Acceptatieniveau', exact: true }).closest('tr')!;
  expect(within(acceptanceRow).getByRole('cell', { name: acceptance, exact: true })).toBeVisible();
  expect(api.aggregate).toHaveBeenCalledTimes(1);
  expect(window.print).not.toHaveBeenCalled();
});


it('translates only known photo scope enums in NL, DE and EN without altering attachment metadata', async () => {
  const { aggregate } = fixture();
  const attachments = [
    { id: 'photo1', filename: 'weld.png', mime_type: 'image/png', scope: 'weld', scope_type: 'weld', scope_id: 'w2' },
    { id: 'photo2', filename: 'project.png', mime_type: 'image/png', scope_type: 'project', scope_id: 'p' },
    { id: 'photo3', filename: 'custom.png', mime_type: 'image/png', scope: 'Eigen lasgroep', scope_type: 'project', scope_id: 'p' },
    { id: 'photo4', filename: 'number.png', mime_type: 'image/png', weld_id: 'w2' },
  ];
  const original = JSON.stringify(attachments);
  api.aggregate.mockResolvedValue({ ...aggregate, welds: [{ id: 'w1', weld_no: 'Las 1' }, { id: 'w2', weld_no: 'weld' }], attachments });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const photos = within(container.querySelector('#photo-evidence') as HTMLElement);
  expect(photos.getByText('Gekoppelde scope: Las')).toBeVisible();
  expect(photos.getByText('Gekoppelde scope: Project')).toBeVisible();
  expect(photos.getByText('Gekoppelde scope: Eigen lasgroep')).toBeVisible();
  expect(screen.getByText('Gekoppelde scope: weld', { exact: true })).toBeVisible();
  act(() => setLanguage('de', false));
  expect(photos.getByText('Verknüpfter Bereich: Schweißnaht')).toBeVisible();
  expect(photos.getByText('Verknüpfter Bereich: Projekt')).toBeVisible();
  expect(photos.getByText('Verknüpfter Bereich: Eigen lasgroep')).toBeVisible();
  expect(screen.getByText('Verknüpfter Bereich: weld', { exact: true })).toBeVisible();
  act(() => setLanguage('en', false));
  expect(photos.getByText('Linked scope: Weld')).toBeVisible();
  expect(photos.getByText('Linked scope: Project')).toBeVisible();
  expect(photos.getByText('Linked scope: Eigen lasgroep')).toBeVisible();
  expect(screen.getByText('Linked scope: weld', { exact: true })).toBeVisible();
  expect(JSON.stringify(attachments)).toBe(original);
});

it('groups only consecutive uninspected welds, preserves order and keeps photo welds separate', async () => {
  const { aggregate } = fixture();
  const welds = Array.from({ length: 7 }, (_, index) => ({ id: 'w' + index, weld_no: 'W-0' + index }));
  api.aggregate.mockResolvedValue({
    ...aggregate, welds,
    attachments: [{ id: 'evidence', filename: 'w4.png', mime_type: 'image/png', scope_type: 'weld', scope_id: 'w4' }],
  });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '3. Volledigheid dossier' });
  const sheets = [...container.querySelectorAll('.rpt-page')].filter(sheet => sheet.querySelector('.rpt-inspection-card'));
  expect(sheets.map(sheet => sheet.querySelectorAll('.rpt-inspection-card').length)).toEqual([3, 1, 1, 2]);
  const headings = sheets.flatMap(sheet => [...sheet.querySelectorAll('h2')].map(h => h.textContent));
  welds.forEach((weld, index) => {
    expect(headings[index]).toContain(weld.weld_no);
    expect(headings[index]).toContain('5.' + (index + 1));
  });
  expect(sheets[2].querySelector('.rpt-short-evidence')).toBeNull();
  expect(sheets[2]).toHaveTextContent('w4.png');
});

it('switches between a marked summary and the complete dossier without reloading or changing its source', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const { container } = showReport();
  const version = await screen.findByRole('combobox', { name: 'Afdrukversie' });
  const title = container.querySelector('.rpt-page-wrap')!.getAttribute('data-ce-report-pdf-title');
  expect(version).toHaveValue('full');
  expect(container.querySelector('.rpt-size')).toHaveTextContent(/ca. \d+ A4/);
  fireEvent.change(version, { target: { value: 'short' } });
  const summary = container.querySelector('.rpt-summary')!;
  expect(summary).toHaveTextContent('Kort overzicht');
  expect(summary).toHaveTextContent('Concept');
  expect(summary).toHaveTextContent(hash);
  expect(summary).toHaveTextContent('43%');
  expect(summary.querySelectorAll('.rpt-register-table tbody tr')).toHaveLength(2);
  expect(container.querySelector('#photo-evidence')).toBeNull();
  expect(container.querySelector('.rpt-page-wrap')).toHaveAttribute('data-ce-report-pdf-title', title?.replace(/-Volledig$/, '-Kort'));
  act(() => setLanguage('en', false));
  expect(summary).toHaveTextContent('Summary');
  fireEvent.change(screen.getByRole('combobox', { name: 'Print version' }), { target: { value: 'full' } });
  expect(container.querySelectorAll('.rpt-photo-evidence-card img')).toHaveLength(2);
  expect(container.querySelector('#audit-trail')).toHaveTextContent(hash);
  expect(api.aggregate).toHaveBeenCalledTimes(1);
  expect(api.review).toHaveBeenCalledTimes(1);
  expect(window.print).not.toHaveBeenCalled();
});

it('prints each photo once and links both the inspection point and register to its caption, even with repeated file names', async () => {
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({
    ...aggregate,
    inspections: [{ id: 'check1', weld_id: 'w1', checks: [{
      code: 'VT', label: 'Visueel', comment: 'Test van bewijs', result: 'conform',
      evidence_attachment_ids: ['photo1', 'unavailable'],
    }] }],
    attachments: [...aggregate.attachments, { ...aggregate.attachments[0] }]
      .map(row => ({ ...row, filename: 'foto.png' })),
  });
  const { container } = showReport();
  await screen.findByRole('heading', { name: '6. Fotobewijs' });
  expect(container.querySelectorAll('img[alt="foto.png"]')).toHaveLength(2);
  expect(container.querySelector('.rpt-repeat-weld')).toHaveTextContent('Las 1');
  expect(container.querySelector('.rpt-control-refs')).toHaveTextContent('Ontbreekt · unavailable');
  expect(container.querySelector('.rpt-control-refs a')).toHaveAttribute('href', '#photo-APP-001');
  expect(container.querySelector('#photo-APP-001')).toHaveTextContent('Las 1');
  expect(container.querySelector('#photo-APP-002')).toHaveTextContent('Las 2');
  expect(container.querySelectorAll('#attachments-appendix a[href="#photo-APP-001"]')).toHaveLength(2);
  expect(container.querySelector('#photo-APP-001 a')).toHaveAttribute('href', '/api/v1/attachments/photo1/download');
  for (const link of container.querySelectorAll('a[href^="#"]')) {
    expect(document.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull();
  }
});

it('links the full repair trail and documents using one register sequence', async () => {
  const { aggregate } = fixture();
  api.aggregate.mockResolvedValue({
    ...aggregate,
    inspections: [{ id: 'check1', weld_id: 'w1', notes: 'Kopplaat KP02', repair_history: [
      { kind: 'finding', criterion: 'Oppervlak', description: 'Onderbreking', evidence_attachment_ids: ['photo1'] },
      { kind: 'repair', description: 'Herstel KP02', evidence_attachment_ids: ['drawing'] },
      { kind: 'reinspection', description: 'Controleer opnieuw' },
      { kind: 'result', description: 'Geen onderbreking meer', status: 'conform' },
    ] }],
    attachments: [...aggregate.attachments, { id: 'drawing', filename: 'T01.pdf', mime_type: 'application/pdf', scope_type: 'project' }],
  });
  const { container } = showReport();
  await screen.findByText('Kopplaat KP02');
  const history = container.querySelector('.rpt-history-table')!;
  expect(history.querySelectorAll('tbody tr')).toHaveLength(4);
  expect(history).toHaveTextContent('Uitkomst · Conform');
  expect(history.querySelector('a[href="#photo-APP-001"]')).toHaveTextContent('APP-001');
  expect(history.querySelector('a[href="#attachment-APP-003"]')).toHaveTextContent('APP-003');
  expect(container.querySelector('#attachment-APP-003')).toHaveTextContent('T01.pdf');
  expect(container.querySelector('#register-APP-003')).toHaveTextContent('T01.pdf');
  expect(container.textContent).not.toContain('APP-DOC-');
});
