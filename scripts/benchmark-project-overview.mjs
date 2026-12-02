/**
 * Controlled UI benchmark, NOT production/API correctness evidence.
 * Serves the real production frontend build against an explicitly synthetic,
 * loopback-only HTTP/1.1 fixture. No external API or credentials are used.
 * Compare the same 20 projects / 2,000 welds / 125 ms per API response.
 * Usage: node scripts/benchmark-project-overview.mjs DIST OUTPUT [RUNS]
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium } from '@playwright/test';

const dist = path.resolve(process.argv[2] || 'dist');
const output = path.resolve(process.argv[3] || 'test-results/project-overview-benchmark.json');
const repeats = Number(process.argv[4] || 5);
const delayMs = 125;
const projects = Array.from({ length: 20 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 200).padStart(12, '0')}`,
  projectnummer: `PERF-${String(i + 1).padStart(3, '0')}`,
  name: `Demonstratieproject ${i + 1}`,
  client_name: 'Fictieve benchmarkopdrachtgever',
  execution_class: 'EXC2',
  status: 'concept',
}));
const welds = (id) => Array.from({ length: 100 }, (_, i) => ({
  id: `${id}-${i}`, project_id: id, weld_number: `L${i + 1}`,
  inspection_status: i < 50 ? 'conform' : i < 70 ? 'not_conform' : i < 80 ? 'not_applicable' : 'uninspected',
  location: `Fictieve locatie ${i + 1}`, description: 'Synthetische las voor herhaalbare browsermeting',
  execution_class: 'EXC2', welder_name: 'Demonstratie',
}));
const reviewStatus = (id) => ['draft', 'changes_requested', 'released'][projects.findIndex((p) => p.id === id) % 3];
let requests = [];
const mode = process.env.BENCHMARK_API_MODE || 'normal';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const mime = (file) => file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : file.endsWith('.json') ? 'application/json' : 'text/html';
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET') {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end('{"detail":"This benchmark allows GET only"}');
        return;
      }
      let payload;
      if (url.pathname === '/api/v1/auth/me') {
        payload = { email: 'performance-fixture@example.com', role: 'ADMIN', tenant_id: 'performance-fixture', tenant_name: 'Demonstratie' };
      } else if (url.pathname === '/api/v1/projects') {
        payload = { items: projects, total: projects.length, page: 1, limit: 20 };
        // The summary is opt-in. Old clients exercise the original detail routes.
        if (url.searchParams.get('include_summary') === 'true' && mode !== 'legacy') {
          payload.items = projects.map((project) => ({ ...project,
            summary: mode === 'malformed' ? { inspections: { assessed: -1 } } : {
              inspections: { total: 100, assessed: 80, rejected: 20 },
              dossier: { status: reviewStatus(project.id), review_is_current: true, blockers_count: 0, revision: `fixture-${project.id}` },
            },
          }));
        }
      } else if (/^\/api\/v1\/projects\/[^/]+\/welds$/.test(url.pathname)) {
        const id = url.pathname.split('/')[4];
        payload = { items: welds(id), total: 100, page: 1, limit: 100 };
      } else if (/^\/api\/v1\/projects\/[^/]+\/ce\/review$/.test(url.pathname)) {
        const id = url.pathname.split('/')[4];
        payload = { status: reviewStatus(id), revision: `fixture-${id}`, latest_review: null, release: null };
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: `Unknown benchmark route ${url.pathname}` }));
        return;
      }
      const body = JSON.stringify(payload);
      const record = { method: req.method, path: url.pathname + url.search, bytes: Buffer.byteLength(body) };
      requests.push(record);
      await wait(delayMs);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(body);
      return;
    }
    const relative = url.pathname === '/' || !path.extname(url.pathname) ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = path.resolve(dist, relative);
    if (!file.startsWith(dist + path.sep)) throw new Error('Invalid asset path');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime(file), 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseURL = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const runs = [];
try {
  for (let i = 0; i < repeats; i++) {
    requests = [];
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    const start = performance.now();
    await page.goto(`${baseURL}/projecten`);
    await page.waitForFunction(() => document.querySelectorAll('.project-list-table .wi-count').length === 20 && Array.from(document.querySelectorAll('.project-list-table .wi-count')).every((n) => n.textContent === '80 / 100') && !document.querySelector('.project-list-table')?.textContent?.includes('Laden…'));
    const readyMs = performance.now() - start;
    const loadRequests = [...requests];
    const labels = await page.locator('.project-list-table tbody tr').allTextContents();
    const beforeSearch = requests.length;
    await page.getByLabel('Zoeken', { exact: true }).pressSequentially('staalbouw', { delay: 30 });
    await page.waitForTimeout(700);
    const searchRequests = requests.slice(beforeSearch);
    if (i === 0) {
      await mkdir(path.dirname(output), { recursive: true });
      await page.screenshot({ path: output.replace(/\.json$/, '-desktop.png'), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: output.replace(/\.json$/, '-mobile.png'), fullPage: true });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Mobile horizontal overflow');
    }
    if (errors.length) throw new Error(errors.join('\n'));
    runs.push({ run: i + 1, ready_ms: Number(readyMs.toFixed(2)), api_requests: loadRequests.length,
      project_requests: loadRequests.filter((r) => r.path.startsWith('/api/v1/projects')).length,
      api_response_bytes: loadRequests.reduce((sum, r) => sum + r.bytes, 0),
      project_records: projects.length,
      detailed_weld_records: loadRequests.filter((r) => /\/welds\?/.test(r.path)).length * 100,
      dossier_detail_records: loadRequests.filter((r) => /\/ce\/review$/.test(r.path)).length,
      typed_characters: 9, search_requests: searchRequests.filter((r) => r.path.startsWith('/api/v1/projects?')).length,
      search_response_bytes: searchRequests.reduce((sum, r) => sum + r.bytes, 0),
      rendered_rows: labels, requests: loadRequests,
    });
    await context.close();
  }
  const median = (key) => [...runs.map((r) => r[key])].sort((a, b) => a - b)[Math.floor(runs.length / 2)];
  const index = await readFile(path.join(dist, 'index.html'), 'utf8');
  const entry = index.match(/<script[^>]+src="([^"]+)"/)?.[1];
  const report = { mode: 'controlled loopback HTTP fixture; not production or authenticated persistence proof',
    api_mode: mode,
    fixture: { projects: 20, welds_per_project: 100, artificial_api_response_delay_ms: delayMs, protocol: 'HTTP/1.1', browser: await browser.version(), viewport: '1440x1000; first run also 390x844', methods: ['GET'], bytes: 'serialized JSON response body bytes, excluding HTTP headers and compression' },
    measured_at: new Date().toISOString(), dist,
    build: { entry, entry_sha256: entry ? createHash('sha256').update(await readFile(path.join(dist, entry))).digest('hex') : null },
    medians: Object.fromEntries(['ready_ms', 'api_requests', 'project_requests', 'api_response_bytes', 'project_records', 'detailed_weld_records', 'dossier_detail_records', 'search_requests', 'search_response_bytes'].map((key) => [key, median(key)])), runs,
  };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, medians: report.medians }));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
