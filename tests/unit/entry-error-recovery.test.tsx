import { lazy, Suspense } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntryErrorBoundary } from '@/components/error/EntryErrorBoundary';

afterEach(() => { vi.unstubAllGlobals(); });

it('recovers a failed entry import without an automatic reload or raw error disclosure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const reload = vi.fn();
  // JSDOM's real Location.reload is non-configurable. Keep its browser window
  // intact and intercept only the handler's explicit location lookup.
  const originalWindow = window;
  vi.stubGlobal('window', new Proxy(originalWindow, {
    get(target, property) {
      return property === 'location'
        ? { reload }
        : Reflect.get(target, property, target);
    },
  }));
  const loadEntry = vi.fn(async () => {
    throw new TypeError('Failed to fetch dynamically imported module: /assets/ProductionApp-old-hash.js private details');
  });
  const Entry = lazy(loadEntry);
  render(<EntryErrorBoundary><Suspense fallback={<p role="status">Laden</p>}><Entry /></Suspense></EntryErrorBoundary>);

  const alert = await screen.findByRole('alert');
  expect(within(alert).getByRole('heading', { name: 'De pagina kon niet worden geladen' })).toBeVisible();
  expect(alert).toHaveTextContent('niet-opgeslagen wijzigingen');
  expect(alert).not.toHaveTextContent(/old-hash|TypeError|private details|Failed to fetch/);
  expect(loadEntry).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();

  await userEvent.click(within(alert).getByRole('button', { name: 'App opnieuw laden' }));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(loadEntry).toHaveBeenCalledTimes(1);
});
