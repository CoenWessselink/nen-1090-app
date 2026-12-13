import { afterEach, expect, it, vi } from 'vitest';
import { isAppPreview, marketingUrl, previewSite } from '@/lib/publicSite';
import { normalizeAuthRedirectTarget } from '@/features/auth/auth-utils';
import { onRequest as api } from '../../functions/api/[[path]].js';
import { onRequest as versioned } from '../../functions/api/v1/[[path]].js';

const stageHost = 'qa-910-1312.nen-1090-app.pages.dev';
const live = 'https://nen1090-api-prod.azurewebsites.net';
const testApi = 'https://nen1090-api-staging-example.westeurope-01.azurewebsites.net';
afterEach(() => {vi.unstubAllGlobals();vi.unstubAllEnvs();});

it.each(['app.weldinspectpro.com','nen-1090-app.pages.dev',stageHost+'.example.org'])('keeps production links on %s and uses the published English root', hostname => {
  vi.stubGlobal('window', {location:{hostname}});
  expect(isAppPreview()).toBe(false);
  expect(marketingUrl('home','en')).toBe('https://weldinspectpro.com/?lang=en');
  expect(marketingUrl('home','de')).toBe('https://weldinspectpro.com/de/?lang=de');
  expect(marketingUrl('pricing','nl')).toBe('https://weldinspectpro.com/nl/prijzen?lang=nl');
  expect(marketingUrl('trial','en')).toBe('https://weldinspectpro.com/trial?lang=en');
  expect(normalizeAuthRedirectTarget(previewSite+'/nl/checkout')).toBe('/dashboard');
});
it.each([stageHost,'abcdef12.nen-1090-app.pages.dev'])('keeps preview navigation on owned test hosts for %s', hostname => {
  vi.stubGlobal('window', {location:{hostname}});
  expect(marketingUrl('home','en')).toBe(previewSite+'/?lang=en');
  expect(marketingUrl('pricing','nl')).toBe(previewSite+'/nl/prijzen?lang=nl');
  expect(marketingUrl('trial','de')).toBe(previewSite+'/de/trial?lang=de');
  const checkout='/nl/checkout?cycle=monthly&seats=3';
  for(const origin of ['',previewSite,'https://weldinspectpro.com'])expect(normalizeAuthRedirectTarget(origin+checkout)).toBe(previewSite+checkout);
  expect(normalizeAuthRedirectTarget(previewSite+'/private')).toBe('/dashboard');
  expect(normalizeAuthRedirectTarget(previewSite+'.example.org'+checkout)).toBe('/dashboard');
});

for (const [label,handler] of [['app',api],['versioned',versioned]] as const) {
  function request(hostname: string, preview?: string) {
    return handler({
      request:new Request('https://'+hostname+'/api/v1/projects', {method:'POST',body:'{}'}),
      env:{AZURE_API_ORIGIN:live,BACKEND_API_BASE:live,WELD_PREVIEW_API_ORIGIN:preview},
      params:{path:['projects']},
    });
  }
  it(label+' rejects unconfigured or invalid preview APIs before making any upstream call', async () => {
    const mock=vi.fn();vi.stubGlobal('fetch',mock);
    for(const invalid of [undefined,live,'https://other.azurewebsites.net',testApi+'.invalid',testApi+'/path',testApi.replace('https:','http:'),testApi.replace('staging','test-prod')]){
      expect((await request(stageHost,invalid)).status).toBe(503);
    }
    expect(mock).not.toHaveBeenCalled();
  });
  it(label+' uses only the explicitly selected staging API and leaves production routes unchanged',async()=>{
    const mock=vi.fn(async()=>Response.json({ok:true}));vi.stubGlobal('fetch',mock);
    for(const host of [stageHost,'app.weldinspectpro.com','nen-1090-app.pages.dev']){
      expect((await request(host,testApi)).status).toBe(200);
      expect(String(mock.mock.lastCall?.[0])).toBe((host===stageHost?testApi:live)+'/api/v1/projects');
      if(host===stageHost)expect(mock.mock.lastCall?.[1]).toMatchObject({redirect:'error'});
    }
  });
}

it('ignores a direct API build setting and prevents an external mutation on previews', async()=>{
  vi.stubGlobal('window', {location: new URL('https://'+stageHost+'/login')});
  vi.stubEnv('VITE_API_BASE_URL',live+'/api/v1');
  vi.resetModules();
  const {env}=await import('@/lib/env');
  expect(env.apiBaseUrl).toBe('/api/v1');
  const {apiRequest}=await import('@/api/client');
  const mock=vi.fn();vi.stubGlobal('fetch',mock);
  await expect(apiRequest(live+'/api/v1/projects',{method:'POST',body:'{}'})).rejects.toMatchObject({status:403});
  expect(mock).not.toHaveBeenCalled();
});
