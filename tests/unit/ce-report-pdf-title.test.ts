import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canonicalCeReportPdfFilename,
  installCeReportPdfTitle,
} from '@/lib/ce-report-pdf-title';
import { startCeReportPrintWhenReady } from '@/lib/ce-report-print-autostart';

const generatedAt = '2026-12-01T23:30:00.000Z';

describe('canonical HTML report filename', () => {
  it('preserves Unicode and spaces in the project name and opdrachtgever', () => {
    expect(canonicalCeReportPdfFilename({
      name: ' Café  Noord ', client_name: 'Müller & Fils',
    }, generatedAt)).toBe('Café Noord-Müller & Fils-02-12-2026.pdf');
  });

  it.each([
    ['2026-12-01T22:59:59Z', '01-12-2026'],
    ['2026-12-01T23:00:00Z', '02-12-2026'],
    ['2026-07-04T21:59:59Z', '04-07-2026'],
    ['2026-07-04T22:00:00Z', '05-07-2026'],
  ])('uses the Amsterdam calendar date for %s', (stamp, date) => {
    expect(canonicalCeReportPdfFilename({ name: 'Project', client_name: 'Klant' }, stamp))
      .toBe(`Project-Klant-${date}.pdf`);
  });

  it('matches backend Windows, control, and Unicode-format character handling', () => {
    expect(canonicalCeReportPdfFilename({
      name: ' .CON.txt. ', client_name: 'Élan/\u202eB:\u0000C\\D?',
    }, generatedAt)).toBe('_CON.txt-Élan--B--C-D--02-12-2026.pdf');
    expect(canonicalCeReportPdfFilename({
      name: '\uFEFFCafé\uFEFF', client_name: '\ud800Projet\udfff',
    }, generatedAt)).toBe('-Café---Projet--02-12-2026.pdf');
    expect(canonicalCeReportPdfFilename({
      name: '\u0085\tProjet\u00a0  du\u2003Nord\u001f', client_name: 'lpt9',
    }, generatedAt)).toBe('Projet du Nord-_lpt9-02-12-2026.pdf');
  });

  it('limits each part to 90 UTF-16 units without splitting an emoji', () => {
    expect(canonicalCeReportPdfFilename({
      name: `${'A'.repeat(88)}😀tail`, client_name: `${'B'.repeat(89)}😀tail`,
    }, generatedAt)).toBe(`${'A'.repeat(88)}😀-${'B'.repeat(89)}-02-12-2026.pdf`);
  });

  it('also limits each part to 110 UTF-8 bytes for Linux filenames', () => {
    const filename = canonicalCeReportPdfFilename({
      name: '工'.repeat(90), client_name: '客'.repeat(90),
    }, generatedAt);
    expect(filename).toBe(`${'工'.repeat(36)}-${'客'.repeat(36)}-02-12-2026.pdf`);
    expect(new TextEncoder().encode(filename!).length).toBeLessThanOrEqual(236);
  });

  it.each([
    undefined,
    null,
    {},
    { name: 42, client_name: ['Klant'] },
    { name: '   ', client_name: '...' },
    { name: '😀', client_name: '/?\u202e' },
  ])('uses the backend defaults for missing or invalid name fields: %j', (project) => {
    expect(canonicalCeReportPdfFilename(project, generatedAt))
      .toBe('Project zonder naam-Opdrachtgever niet vastgelegd-02-12-2026.pdf');
  });

  it.each(['', 'not-a-date'])('does not invent a generation date for %j', (stamp) => {
    expect(canonicalCeReportPdfFilename({ name: 'Project', client_name: 'Klant' }, stamp)).toBeNull();
  });
});

describe('HTML report print title installation', () => {
  let originalPrint: typeof window.print;
  let printedTitles: string[];
  let observers: MutationObserver[];
  let listeners: Array<[string, EventListenerOrEventListenerObject]>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(generatedAt));
    window.history.replaceState({}, '', '/projecten/path-uuid/ce-report?print=1');
    document.title = 'WeldInspect Pro';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-ce-report-ready');
    document.documentElement.removeAttribute('data-ce-report-blocked');
    delete window.__wipCeReportPdfTitleInstalled__;
    window.__wipCeReportPrintAutostartFired__ = false;
    originalPrint = window.print;
    printedTitles = [];
    window.print = vi.fn(() => { printedTitles.push(document.title); });
    const NativeObserver = MutationObserver;
    observers = [];
    vi.stubGlobal('MutationObserver', class extends NativeObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        observers.push(this);
      }
    });
    const addListener = vi.spyOn(window, 'addEventListener');
    installCeReportPdfTitle();
    listeners = addListener.mock.calls.map(([type, listener]) => [type, listener]);
  });

  afterEach(() => {
    observers.forEach((observer) => observer.disconnect());
    listeners.forEach(([type, listener]) => window.removeEventListener(type, listener));
    window.print = originalPrint;
    delete window.__wipCeReportPdfTitleInstalled__;
    document.body.innerHTML = '';
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function report(title = 'Café Noord-Müller & Fils-02-12-2026') {
    const root = document.createElement('div');
    root.className = 'rpt-page-wrap';
    root.setAttribute('data-ce-report-pdf-title', title);
    document.body.replaceChildren(root);
    return root;
  }

  it('applies the canonical title before global print and beforeprint without recalculating the date', () => {
    const root = report();
    window.print();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    document.title = 'Another title';
    window.dispatchEvent(new Event('beforeprint'));
    expect(document.title).toBe(root.getAttribute('data-ce-report-pdf-title'));
    window.print();
    expect(printedTitles).toEqual([
      'Café Noord-Müller & Fils-02-12-2026',
      'Café Noord-Müller & Fils-02-12-2026',
    ]);
  });

  it('applies the same title for automatic printing and preserves readiness checks', async () => {
    report();
    document.documentElement.setAttribute('data-ce-report-ready', '1');
    document.documentElement.setAttribute('data-ce-report-blocked', '1');
    const blocked = startCeReportPrintWhenReady(200);
    await vi.advanceTimersByTimeAsync(300);
    expect(await blocked).toBe(false);
    expect(printedTitles).toEqual([]);
    expect(document.documentElement).toHaveAttribute('data-ce-report-blocked', '1');
    document.documentElement.removeAttribute('data-ce-report-blocked');
    expect(await startCeReportPrintWhenReady()).toBe(true);
    expect(await startCeReportPrintWhenReady()).toBe(false);
    expect(printedTitles).toEqual(['Café Noord-Müller & Fils-02-12-2026']);
  });

  it('observes source-title changes without repeatedly mutating an already equal document title', async () => {
    const root = report();
    const titleSetter = vi.spyOn(document, 'title', 'set');
    await vi.advanceTimersByTimeAsync(100);
    expect(titleSetter).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(titleSetter).toHaveBeenCalledTimes(1);
    root.setAttribute('data-ce-report-pdf-title', 'Nieuw project-Klant-03-12-2026');
    await vi.advanceTimersByTimeAsync(100);
    expect(document.title).toBe('Nieuw project-Klant-03-12-2026');
    expect(titleSetter).toHaveBeenCalledTimes(2);
    installCeReportPdfTitle();
    expect(observers).toHaveLength(1);
  });

  it('does not guess names from cover text, project codes, or a path UUID when source metadata is missing', () => {
    document.body.innerHTML = '<div class="rpt-page-wrap"><div class="rpt-cover"><h1>Wrong name</h1></div></div>';
    window.dispatchEvent(new Event('beforeprint'));
    expect(document.title).toBe('WeldInspect Pro');
    report();
    window.history.replaceState({}, '', '/projecten/path-uuid/overzicht');
    window.dispatchEvent(new Event('beforeprint'));
    expect(document.title).toBe('WeldInspect Pro');
  });
});
