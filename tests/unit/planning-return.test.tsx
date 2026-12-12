import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { PlanningReturn } from '@/features/welds/PlanningReturn';
import { apiRequest } from '@/api/client';

vi.mock('@/api/client', () => ({ apiRequest: vi.fn() }));
vi.mock('@/i18n', () => ({ useLanguage: () => 'nl' }));

const projectId = '00000000-0000-4000-8000-000000000200';
const weldId = '00000000-0000-4000-8000-000000000300';
const otherWeld = '00000000-0000-4000-8000-000000000301';
const hash = '#cws-planning=cop.00000000-0000-4000-8000-000000000999';
const first = { projectId, weldId, hash, revision: 'r1' };
const second = { ...first, revision: 'r2' };

function view(saved = first, disabled = false, weld = weldId) {
  return (
    <StrictMode>
      <MemoryRouter initialEntries={['/inspectie' + hash]}>
        <PlanningReturn projectId={projectId} weldId={weld} disabled={disabled}
          canRequest={!disabled} saved={saved} />
      </MemoryRouter>
    </StrictMode>
  );
}

beforeEach(() => {
  vi.mocked(apiRequest).mockReset().mockResolvedValue({
    project_id: projectId, weld_id: weldId, persisted: true,
    revision: 'r3', overall_status: 'conform', review_required: false,
  });
});

it('waits for a new completed save and consumes the opt-in once, even if a newer revision blocks the return', async () => {
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('checkbox'));
  rerender(view(first));
  rerender(view(second, true));
  expect(apiRequest).not.toHaveBeenCalled();
  rerender(view(second));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Status niet beschikbaar'));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  rerender(view({ ...second, revision: 'r4' }));
  expect(apiRequest).toHaveBeenCalledTimes(1);
  expect(apiRequest).toHaveBeenCalledWith(
    `/projects/${projectId}/welds/${weldId}/inspection`, expect.objectContaining({ cache: 'no-store' }),
  );
});

it('does not transfer an opt-in to a different weld or back to the original one', () => {
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('checkbox'));
  rerender(view({ ...second, weldId: otherWeld }, false, otherWeld));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  rerender(view(second));
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(apiRequest).not.toHaveBeenCalled();
});
