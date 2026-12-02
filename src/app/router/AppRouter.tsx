import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { routerConfig } from '@/app/router/routes';
import { withRouteErrorBoundaries } from '@/app/router/RouteErrorBoundary';

const router = createBrowserRouter(withRouteErrorBoundaries(routerConfig));

export function AppRouter() {
  return <RouterProvider router={router} />;
}
