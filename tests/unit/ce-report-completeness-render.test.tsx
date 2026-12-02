import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CeReportPrintPage } from '@/features/ce-dossier/CeReportPrintPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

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
  expect(root).toHaveAttribute('data-ce-report-pdf-title', 'Écluses Nord-Müller & Fils-02-12-2026');
  expect(within(container.querySelector('.rpt-cover') as HTMLElement)
    .getByRole('row', { name: /^Bedrijf \/ fabrikant/ })).toHaveTextContent('Fabricant A');

  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
  fireEvent.click(screen.getByRole('button', { name: /Concept afdrukken/ }));
  await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
  expect(root).toHaveAttribute('data-ce-report-pdf-title', 'Écluses Nord-Müller & Fils-02-12-2026');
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
