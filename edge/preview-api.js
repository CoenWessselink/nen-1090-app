// A preview never inherits the live binding. Configure a separate non-production
// Azure app via WELD_PREVIEW_API_ORIGIN. Missing or invalid settings fail closed.
export function isPreview(hostname) {
  return /^[a-z0-9-]+\.nen-1090-app\.pages\.dev$/i.test(hostname);
}

export function previewApiOrigin(env) {
  const value = String(env?.WELD_PREVIEW_API_ORIGIN || '').trim();
  if (!/^https:\/\/nen1090-api-(?:qa|staging|test|preview)(?:-[a-z\d-]+)?(?:\.[a-z\d-]+)?\.azurewebsites\.net\/?$/i.test(value)) throw new Error('Missing preview API');
  const origin = new URL(value).origin;
  if (/-prod(?:uction)?(?:[-.]|$)/i.test(origin)) throw new Error('Invalid preview API');
  return origin;
}
