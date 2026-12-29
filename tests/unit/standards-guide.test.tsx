import { afterEach, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StandardsGuide } from '@/features/instellingen/StandardsGuide';
import { standardReferences } from '@/features/instellingen/standardReferences';
import { setLanguage } from '@/i18n/language';

afterEach(() => act(() => setLanguage('nl', false)));

it('lists 50 distinct standards with a direct HTTPS publisher page and no preset editions', () => {
  const sources: Record<string, string[]> = {
    NEN: ['www.nen.nl'], ISO: ['www.iso.org'], AWS: ['www.aws.org', 'pubs.aws.org'],
    API: ['www.api.org'], ASME: ['www.asme.org'],
  };
  const groups = standardReferences();
  const norms = groups.flatMap(group => group.standards);
  expect(groups).toHaveLength(9);
  expect(norms).toHaveLength(50);
  expect(new Set(norms.map(norm => norm.code)).size).toBe(50);
  expect(new Set(norms.map(norm => norm.source)).size).toBe(50);
  for (const item of norms) {
    const source = new URL(item.source);
    expect(source.protocol).toBe('https:');
    expect(sources[item.publisher]).toContain(source.hostname);
    expect(source.pathname).not.toBe('/');
    expect(item.code).not.toContain(':');
  }
  expect(norms.find(norm => norm.code === 'ISO 5817')?.description).not.toMatch(/aluminium/i);
  expect(norms.find(norm => norm.code === 'ISO 10042')?.description).toMatch(/aluminium/i);
});

it('searches by exact part number, combines topic and method and clears only guide filters', async () => {
  const user = userEvent.setup();
  const { container } = render(<StandardsGuide />);
  expect(container.querySelector('details')?.open).toBe(false);
  await user.click(screen.getByText('Normwijzer'));
  const search = screen.getByRole('searchbox', { name: 'Zoeken in de normwijzer' });
  const topic = screen.getByRole('combobox', { name: 'Onderwerp kiezen' });
  expect(screen.getAllByRole('link')).toHaveLength(50);
  for (const [term, code] of [
    ['EN 1090-1', 'EN 1090-1'], ['ISO9606‑2', 'ISO 9606-2'], ['AWS D1.1', 'AWS D1.1'],
    ['NEN-EN-ISO 17637', 'ISO 17637'], ['VT', 'ISO 17637'], ['Lascoordinatie', 'ISO 14731'],
  ]) {
    await user.clear(search);
    await user.type(search, term);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText(code)).toBeVisible();
  }
  await user.clear(search);
  await user.type(search, 'PAUT');
  expect(screen.getAllByRole('link')).toHaveLength(2);
  await user.selectOptions(topic, 'acceptance');
  const soleLink = screen.getByRole('link');
  expect(soleLink).toHaveAttribute('href', 'https://www.iso.org/standard/64266.html');
  expect(soleLink).toHaveAttribute('target', '_blank');
  expect(soleLink).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByRole('status')).toHaveTextContent('1 van 50 normen');
  await user.selectOptions(topic, 'methods');
  expect(screen.getByRole('link')).toHaveAttribute('href', 'https://www.iso.org/standard/72747.html');
  await user.selectOptions(topic, 'people');
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.getByText(/Geen norm gevonden/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Normfilters wissen' }));
  expect(search).toHaveValue('');
  expect(topic).toHaveValue('');
  expect(screen.getAllByRole('link')).toHaveLength(50);
});

it('keeps the publisher and filter stable when changing language and translates the descriptions', async () => {
  const user = userEvent.setup();
  render(<StandardsGuide />);
  await user.click(screen.getByText('Normwijzer'));
  await user.type(screen.getByRole('searchbox'), '10042');
  const source = 'https://www.iso.org/standard/70566.html';
  for (const [lang, heading, wording] of [
    ['en', 'Standards guide', /arc welds in aluminium/],
    ['de', 'Normenübersicht', /Lichtbogenschweißverbindungen aus Aluminium/],
    ['nl', 'Normwijzer', /booglassen van aluminium/],
  ] as const) {
    act(() => setLanguage(lang, false));
    expect(screen.getByText(heading)).toBeVisible();
    expect(screen.getByRole('searchbox')).toHaveValue('10042');
    expect(within(screen.getByRole('listitem')).getByText(wording)).toBeVisible();
    expect(screen.getByRole('link')).toHaveAttribute('href', source);
  }
});
