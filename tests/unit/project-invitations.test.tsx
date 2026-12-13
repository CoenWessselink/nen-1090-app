import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { setLanguage } from '@/i18n/language';
import { GuestProjectPage } from '@/features/mobile/GuestProjectPage';
import { ProjectInvitationsPage } from '@/features/mobile/ProjectInvitationsPage';

const fixture = vi.hoisted(() => ({
  support: false, admin: false, impersonating: false, platform: false, company: 'Beta',
  readGuestCard: vi.fn(), invitations: vi.fn(), invite: vi.fn(), updateInvitation: vi.fn(), sharedProject: vi.fn(),
}));
vi.mock('@/api/projectInvitations', () => fixture);
vi.mock('@/api/projects', () => ({
  getProject: async () => ({ id: 'p', name: 'Veld', code:'P01' }),
}));
vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({
    user: { tenantId: fixture.company, tenantDisplayName: fixture.company, email:'reader@example.test' },
    isImpersonating: fixture.impersonating,
    hasPermission: (key: string) => key === 'projects.read' || (key === 'projects.invite' && fixture.admin) || (key === 'tenants.read' && fixture.platform),
  }),
}));
vi.mock('@/features/mobile/WorkflowUI', () => ({ useSupportReadScope: () => fixture.support }));

const pending = { id:'invite', project_id:'p', project_name:'Veld', project_code:'P01',
  organization:'North', status:'pending', role:'viewer', expires_at:'2099-01-01T00:00:00Z' };

function mount(path = '/projecten/uitnodigingen') {
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/projecten/gast/:invitationId" element={<GuestProjectPage />} />
      <Route path="/projecten/uitnodigingen" element={<ProjectInvitationsPage />} />
      <Route path="/projecten/:projectId/uitnodigingen" element={<ProjectInvitationsPage />} />
    </Routes>
  </MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  setLanguage('nl', false);
  fixture.support = false;
  fixture.platform = false;
  fixture.admin = false;
  fixture.impersonating = false;
  fixture.invitations.mockReset().mockResolvedValue({items:[pending]});
  fixture.invite.mockReset();
  fixture.updateInvitation.mockReset();
  fixture.sharedProject.mockReset();
});

it.each(['support', 'impersonating', 'platform'] as const)('blocks the inbox in %s sessions', flag => {
  fixture[flag] = true;
  mount();
  expect(screen.getByRole('alert')).toBeVisible();
  expect(fixture.invitations).not.toHaveBeenCalled();
});

it('blocks direct management URLs for readers', () => {
  mount('/projecten/p/uitnodigingen');
  expect(screen.getByRole('alert')).toBeVisible();
  expect(fixture.invitations).not.toHaveBeenCalled();
});

it('never selects a different invitation when a mail link is unavailable', async () => {
  mount('/projecten/uitnodigingen?invitation=other');
  expect(await screen.findByText(/Deze uitnodiging is niet beschikbaar/)).toBeVisible();
  expect(screen.queryByText(/P01/)).toBeNull();
  expect(fixture.updateInvitation).not.toHaveBeenCalled();
});

it('requires confirmation naming the active company, then opens only a matching summary', async () => {
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole('button',{name:'Uitnodiging accepteren'}));
  expect(screen.getByRole('dialog')).toHaveTextContent('namens Beta');
  expect(fixture.updateInvitation).not.toHaveBeenCalled();
  fixture.invitations.mockResolvedValue({items:[{...pending, status:'accepted'}]});
  await user.click(screen.getByRole('button',{name:'Bevestigen'}));
  await waitFor(() => expect(fixture.updateInvitation).toHaveBeenCalledWith('invite','accept'));
  fixture.sharedProject.mockResolvedValue({item:{...pending,status:'accepted'}, project:{id:'other', execution_class:'private'}});
  await user.click(await screen.findByRole('button',{name:'Projectkaart openen'}));
  expect(await screen.findByText('De projectkaart is niet meer beschikbaar.')).toBeVisible();
  expect(screen.queryByText('private')).toBeNull();
});

it('reuses the request id after a lost response and changes it for a new address', async () => {
  fixture.admin = true;
  fixture.invitations.mockResolvedValue({items:[]});
  fixture.invite.mockRejectedValue(new Error('response lost'));
  const user = userEvent.setup();
  mount('/projecten/p/uitnodigingen');
  const email = await screen.findByLabelText('E-mailadres van de ontvanger');
  const send = screen.getByRole('button',{name:'Uitnodigen'});
  await user.type(email, 'reader@example.test');
  await user.click(send);
  await screen.findByRole('alert');
  await user.click(send);
  await waitFor(() => expect(fixture.invite).toHaveBeenCalledTimes(2));
  expect(fixture.invite.mock.calls[0][2]).toBeTruthy();
  expect(fixture.invite.mock.calls[0]).toEqual(fixture.invite.mock.calls[1]);
  await user.clear(email);
  await user.type(email, 'other@example.test');
  await user.click(send);
  await waitFor(() => expect(fixture.invite).toHaveBeenCalledTimes(3));
  expect(fixture.invite.mock.calls[2][2]).not.toBe(fixture.invite.mock.calls[0][2]);
});


it('offers guests only with a compatible API and requires explicit selection', async () => {
  fixture.admin = true;
  const legacy = mount('/projecten/p/uitnodigingen');
  await screen.findByLabelText('E-mailadres van de ontvanger');
  expect(screen.queryByRole('checkbox')).toBeNull();
  legacy.unmount();
  fixture.invitations.mockResolvedValue({items:[], guest_enabled:true});
  const user = userEvent.setup();
  mount('/projecten/p/uitnodigingen');
  const box = await screen.findByRole('checkbox');
  expect(box).not.toBeChecked();
  await user.click(box);
  await user.type(screen.getByLabelText('E-mailadres van de ontvanger'), 'guest@example.test');
  await user.click(screen.getByRole('button', {name:'Uitnodigen'}));
  await waitFor(() => expect(fixture.invite).toHaveBeenCalledWith(
    'p','guest@example.test',expect.any(String),'',true));
});

it('opens a single verified guest summary and clears the display on close', async () => {
  const id = '23357d64-133e-4bb3-9adc-853f5d3137fa';
  const user = userEvent.setup();
  fixture.readGuestCard.mockResolvedValue({session:'private', item:{...pending,id,guest:true,status:'accepted',
    expires_at:new Date(Date.now()+60000).toISOString()},project:{id:'p',code:'QA',name:'Bridge',inspection_count:2}});
  mount('/projecten/gast/' + id);
  expect(fixture.readGuestCard).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Tiencijferige code uit de e-mail'), '0102030405');
  await user.click(screen.getByRole('button', {name:'Projectkaart openen'}));
  expect(await screen.findByText(/Bridge/)).toBeVisible();
  expect(fixture.readGuestCard).toHaveBeenCalledWith(id,'0102030405',expect.any(AbortSignal));
  expect(fixture.invitations).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', {name:'Projectkaart sluiten'}));
  expect(screen.queryByText(/Bridge/)).toBeNull();
  expect(screen.getByLabelText('Tiencijferige code uit de e-mail')).toHaveValue('');
});
