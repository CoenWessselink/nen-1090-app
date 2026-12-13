import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLanguage } from '@/i18n/language';
import { usePersonalList } from '@/features/mobile/usePersonalList';

const fixture = vi.hoisted(() => ({
  support:false, impersonating:false, tenant:'beta', email:'a@example.com', role:'tenant_user',
  get:vi.fn(), put:vi.fn(),
}));
vi.mock('@/api/client', () => ({
  default:fixture, ApiError:class extends Error { status=409; },
}));
vi.mock('@/app/store/auth-store', () => ({
  useAuthStore: (select: (s:unknown) => unknown) => select({
    user:{tenantId:fixture.tenant,email:fixture.email,role:fixture.role}, impersonation:{active:fixture.impersonating},
  }),
}));
vi.mock('@/features/superadmin/customers/supportSessionStore', () => ({
  useSupportSessionStore: () => fixture.support,
}));

function Harness({project}: {project?:string}) {
  const personal = usePersonalList(project ? 'inspections' : 'projects', {client:'Opdrachtgever'}, project);
  return <>{personal.controls}<output data-testid="params">{personal.params.toString()}</output>
    <output data-testid="column">{String(personal.shown('client'))}</output></>;
}
let cache: QueryClient;
function tree(path = '/', project?:string) {
  return <QueryClientProvider client={cache}><MemoryRouter initialEntries={[path]}>
    <Harness project={project}/>
  </MemoryRouter></QueryClientProvider>;
}
beforeEach(() => {
  setLanguage('nl',false);
  cache = new QueryClient();
  Object.assign(fixture,{support:false, impersonating:false, tenant:'beta', email:'a@example.com', role:'tenant_user'});
  fixture.get.mockReset().mockResolvedValue({version:4,settings:{
    columns:[], zoom:110, filters:{q:'Zoek',view:'cards',status:'conform'}, language:'de',
  }});
  fixture.put.mockReset().mockResolvedValue({version:5,settings:{}});
});
afterEach(() => cache.clear());

it('restores personal filters and forgets them immediately when the company changes', async () => {
  const root = render(tree());
  await waitFor(() => expect(screen.getByTestId('params')).toHaveTextContent('q=Zoek'));
  expect(screen.getByTestId('column')).toHaveTextContent('false');
  fixture.get.mockResolvedValue({version:0,settings:{}});
  fixture.tenant='alpha';
  root.rerender(tree());
  expect(screen.getByTestId('params')).toBeEmptyDOMElement();
  expect(screen.getByTestId('column')).toHaveTextContent('true');
  await waitFor(() => expect(fixture.get).toHaveBeenLastCalledWith('/preferences?screen=projects&expectedTenant=alpha',expect.anything()));
});

it('preserves explicit links, excludes authorization and page fields and retains unrelated preferences', async () => {
  const user = userEvent.setup();
  render(tree('/?q=Test&page=3&next=private&status=conform&view=table'));
  await user.click(screen.getByText('Mijn weergave'));
  await waitFor(() => expect(screen.getByLabelText('Tekstgrootte')).toHaveValue('110'));
  await user.click(screen.getByText('Weergave en filters bewaren'));
  expect(fixture.put).toHaveBeenCalledWith('/preferences?screen=projects&expectedTenant=beta', {
    version:4, settings:{filters:{q:'Test',status:'conform',view:'table'},columns:[],zoom:110,language:'de'},
  });
});

it.each(['support','impersonating','platform'] as const)('does not send personal data in %s sessions', flag => {
  if (flag === 'platform') fixture.role='platform_admin'; else fixture[flag]=true;
  render(tree());
  expect(screen.queryByText('Mijn weergave')).toBeNull();
  expect(fixture.get).not.toHaveBeenCalled();
});

it('does not copy a different project search or an unknown worklist to the next project', async () => {
  fixture.get.mockResolvedValue({version:1,settings:{columns:[],filters:{q:'A',view:'secret'},lastProjectId:'A'}});
  render(tree('/','B'));
  await waitFor(() => expect(screen.getByTestId('column')).toHaveTextContent('false'));
  expect(screen.getByTestId('params')).toBeEmptyDOMElement();
});
