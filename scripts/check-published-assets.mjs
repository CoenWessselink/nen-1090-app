// Check all chunks used by lazy routes, including the browser CORS cache variant.
// An HTML fallback in either cache makes the app unusable despite a correct release.json.
import { readFile, readdir } from 'node:fs/promises';
const root = new URL('https://app.weldinspectpro.com/');
const expected = await readFile('release/index.html', 'utf8');
const entries = [...expected.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:css|js))"/g)].map(match => match[1]);
if (!entries.some(path => path.endsWith('.css')) || !entries.some(path => path.endsWith('.js'))) {
  throw new Error('Missing release entry points');
}
// The release manifest can reach an edge before the HTML for a particular route.
// Wait for the actual entry references before asking that edge for any new chunk.
for (const path of ['/', '/login', '/demo/']) {
  const page = await fetch(new URL(path, root), {signal: AbortSignal.timeout(15000)});
  const html = await page.text();
  if (!page.ok || !entries.every(entry => html.includes(entry))) {
    throw new Error('Public route not yet on the validated release: ' + path);
  }
}
const paths = (await readdir('release/assets')).filter(name => /\.(?:css|js)$/.test(name)).map(name => '/assets/' + name);
if (entries.some(path => !paths.includes(path))) throw new Error('Incomplete release');
const queue = paths.flatMap(path => [false, true].map(withOrigin => ({path, withOrigin})));
async function check() {
  while (queue.length) {
    const {path, withOrigin} = queue.shift();
    const response = await fetch(new URL(path, root), {
      headers: withOrigin ? { Origin: root.origin } : {},
      redirect: 'error', signal: AbortSignal.timeout(15000)
    });
    const type = response.headers.get('content-type')?.split(';')[0];
    const valid = path.endsWith('.css') ? type === 'text/css' : ['application/javascript','text/javascript'].includes(type);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !valid || !bytes.length || !bytes.equals(await readFile('release' + path))) {
      throw new Error('Incorrect asset response: ' + path + ' (' + response.status + ', ' + type + ', origin=' + withOrigin + ')');
    }
  }
}
await Promise.all([check(),check(),check(),check()]);
console.log('Verified', paths.length, 'assets with and without a browser Origin.');
