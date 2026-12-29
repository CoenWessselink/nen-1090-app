// A successful manifest probe alone cannot detect an HTML fallback cached
// in place of a stylesheet or module. Check the real, unmodified public URLs.
import { readFile } from 'node:fs/promises';
const root = new URL('https://app.weldinspectpro.com/');
const expected = await readFile('release/index.html', 'utf8');
const entries = [...expected.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:css|js))"/g)].map(match => match[1]);
if (!entries.some(path => path.endsWith('.css')) || !entries.some(path => path.endsWith('.js'))) {
  throw new Error('Missing release entry points');
}
for (const path of entries) {
  const response = await fetch(new URL(path, root), { redirect: 'error', signal: AbortSignal.timeout(15000) });
  const type = response.headers.get('content-type')?.split(';')[0];
  const valid = path.endsWith('.css') ? type === 'text/css' : ['application/javascript','text/javascript'].includes(type);
  if (!response.ok || !valid || !(await response.text()).trim()) {
    throw new Error('Incorrect asset response: ' + path + ' (' + response.status + ', ' + type + ')');
  }
  console.log(path, type);
}
