import { useEffect } from 'react';
import { useRouteError, type RouteObject } from 'react-router-dom';
import { ApplicationErrorPanel } from '@/components/error/ApplicationErrorPanel';
import { captureClientException } from '@/lib/sentry';

export function RouteErrorBoundary() {
  const error = useRouteError();

  useEffect(() => {
    void captureClientException(error, { boundary: 'RouteErrorBoundary' });
  }, [error]);

  // Keep Vite's rejected import intact so React Router can render this panel.
  // Cancelling vite:preloadError would hide the rejection without a module.
  return <ApplicationErrorPanel error={error} />;
}

export function withRouteErrorBoundaries(routes: RouteObject[]): RouteObject[] {
  return routes.map((route) => {
    const errorElement = route.errorElement ?? <RouteErrorBoundary />;
    if (route.index === true) return { ...route, errorElement };
    return {
      ...route,
      index: false,
      errorElement,
      children: route.children ? withRouteErrorBoundaries(route.children) : undefined,
    };
  });
}
