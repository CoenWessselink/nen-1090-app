import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProjectFlowNavigation } from '@/features/mobile/ProjectFlowNavigation';

it('keeps the four project steps and secondary areas reachable without invented completion marks', () => {
  render(<MemoryRouter><ProjectFlowNavigation projectId="p" active="ce-v2" /></MemoryRouter>);
  const steps = within(screen.getByRole('navigation', { name: 'Projectstappen' }));
  expect(steps.getAllByRole('link')).toHaveLength(4);
  expect(steps.getByRole('link', { name: /2\s*Uitgangspunten/ })).toHaveAttribute('href', '/projecten/p/bewerken?step=uitgangspunten');
  expect(steps.getByRole('link', { name: /4\s*Rapportage/ })).toHaveAttribute('aria-current', 'step');
  expect(steps.getByRole('link', { name: /3\s*Lassen controleren/ })).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('link', { name: 'Documenten', exact: true })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Historie', exact: true })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Onderdelen', exact: true })).toHaveAttribute('href', '/projecten/p/overzicht#onderdelen');
});
it('keeps support read-only and makes unsaved project steps unavailable', () => {
  const { rerender } = render(<MemoryRouter><ProjectFlowNavigation projectId="p" active="uitgangspunten" support /></MemoryRouter>);
  expect(screen.getByRole('link', { name: /2\s*Uitgangspunten/ })).toHaveAttribute('href', '/projecten/p/overzicht#uitgangspunten');
  expect(screen.queryByRole('link', { name: 'Documenten', exact: true })).not.toBeInTheDocument();
  rerender(<MemoryRouter><ProjectFlowNavigation active="overzicht" onSetupStep={() => {}} /></MemoryRouter>);
  expect(screen.getByRole('link', { name: /3\s*Lassen controleren/ })).not.toHaveAttribute('href');
  expect(screen.getByRole('link', { name: /3\s*Lassen controleren/ })).toHaveAttribute('aria-disabled', 'true');
});
