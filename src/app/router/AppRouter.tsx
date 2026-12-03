import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { routerConfig } from '@/app/router/routes';
import { withRouteErrorBoundaries } from '@/app/router/RouteErrorBoundary';
import { getLanguage, setLanguage, validLanguage } from '@/i18n/language';

const router = createBrowserRouter(withRouteErrorBoundaries(routerConfig));
let previousLanguageLocation = router.state.location.pathname + router.state.location.search;
router.subscribe(state => {
  const next = state.location.pathname + state.location.search;
  if (next === previousLanguageLocation) return;
  previousLanguageLocation = next;
  const language = validLanguage(new URLSearchParams(state.location.search).get('lang'));
  if (language && language !== getLanguage()) setLanguage(language, false);
});

export function AppRouter() {
  return <RouterProvider router={router} />;
}
