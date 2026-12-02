import { lazy, Suspense } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { withRouteErrorBoundaries } from '@/app/router/RouteErrorBoundary';
import { ApplicationErrorPanel, isPageLoadError } from '@/components/error/ApplicationErrorPanel';
import { ErrorBoundary } from '@/components/error/ErrorBoundary';

vi.mock('@/lib/sentry', () => ({ captureClientException: vi.fn() }));

const missingChunk = new TypeError(
  'Failed to fetch dynamically imported module: https://app.weldinspectpro.com/assets/MobileProject360Page-old-hash.js',
);

beforeEach(() => {
  // React reports caught test errors to the console as well as the boundary.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

it('keeps the app shell and shows Dutch recovery when a lazy route chunk fails', async () => {
  const loadPage = vi.fn(async () => { throw missingChunk; });
  const Page = lazy(loadPage);
  const router = createMemoryRouter(withRouteErrorBoundaries([
    {
      path: '/',
      element: <><nav aria-label="Appnavigatie">Projecten</nav><Outlet /></>,
      children: [{ path: 'project', element: <Page /> }],
    },
  ]), { initialEntries: ['/project'] });
  render(<Suspense fallback="Laden"><RouterProvider router={router} /></Suspense>);

  await screen.findByRole('heading', { name: 'De pagina kon niet worden geladen' });
  expect(screen.getByRole('navigation', { name: 'Appnavigatie' })).toBeVisible();
  const error = screen.getByRole('alert');
  expect(within(error).getByRole('button', { name: 'App opnieuw laden' })).toBeEnabled();
  expect(error).toHaveTextContent('niet-opgeslagen wijzigingen');
  expect(error).not.toHaveTextContent(/old-hash|TypeError|Unexpected Application Error|Failed to fetch/);
  expect(loadPage).toHaveBeenCalledTimes(1);
});

it('requires an explicit user action before reloading', async () => {
  const reload = vi.fn();
  render(<ApplicationErrorPanel error={missingChunk} onReload={reload} />);
  expect(reload).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'App opnieuw laden' }));
  expect(reload).toHaveBeenCalledTimes(1);
});

it('does not expose raw loader errors or stacks', async () => {
  const router = createMemoryRouter(withRouteErrorBoundaries([
    {
      path: '/',
      loader: () => { throw new Error('Internal database secret and stack'); },
      element: <p>Pagina</p>,
    },
  ]));
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: 'Er is iets misgegaan' });
  expect(screen.getByRole('alert')).not.toHaveTextContent(/database|secret|stack|Unexpected/);
});

it('also sanitizes errors outside the router', () => {
  function BrokenApp(): never { throw new Error('Private implementation details'); }
  render(<ErrorBoundary><BrokenApp /></ErrorBoundary>);
  expect(screen.getByRole('heading', { name: 'Er is iets misgegaan' })).toBeVisible();
  expect(screen.getByRole('alert')).not.toHaveTextContent('Private implementation details');
});

it('recognizes browser module-load failures without classifying unrelated errors as updates', () => {
  expect(isPageLoadError(missingChunk)).toBe(true);
  expect(isPageLoadError(new TypeError('error loading dynamically imported module: /assets/missing.js'))).toBe(true);
  expect(isPageLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
  expect(isPageLoadError(new Error('Unable to preload CSS for /assets/missing.css'))).toBe(true);
  expect(isPageLoadError(new Error('An inspection could not be saved'))).toBe(false);
  expect(isPageLoadError(null)).toBe(false);
});

it('preserves an existing route-specific error boundary', async () => {
  const router = createMemoryRouter(withRouteErrorBoundaries([
    {
      path: '/',
      loader: () => { throw new Error('Specific failure'); },
      errorElement: <p>Specifieke herstelactie</p>,
    },
  ]));
  render(<RouterProvider router={router} />);
  expect(await screen.findByText('Specifieke herstelactie')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'App opnieuw laden' })).not.toBeInTheDocument();
});
