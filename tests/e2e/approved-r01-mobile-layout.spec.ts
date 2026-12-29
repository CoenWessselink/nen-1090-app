import { expect, test, type Page } from '@playwright/test';

const API = process.env.PLAYWRIGHT_API_URL || '';
const PROJECT = '00000000-0000-4000-8000-000000000200';
const TEMPLATE = '00000000-0000-4000-8000-000000000402';
const loopback = (url: string) =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

test.beforeAll(() => {
  if (
    process.env.WELD_E2E_ALLOW_MUTATIONS !== '1' ||
    !API ||
    !loopback(API) ||
    !loopback(process.env.PLAYWRIGHT_BASE_URL || '')
  ) {
    throw new Error(
      'Mobile geometry requires the isolated, loopback-only API fixture.',
    );
  }
});

async function assertControlsUncovered(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const nav = document
          .querySelector('.mobile-tabbar')!
          .getBoundingClientRect();
        const actions = document.querySelector('.wi-sticky-actions')!;
        const topbar = document.querySelector('.topbar')!.getBoundingClientRect();
        const buttons = [...actions.querySelectorAll('button')];
        return {
          navigationAtViewportBottom:
            nav.height > 0 && Math.abs(nav.bottom - innerHeight) <= 1,
          controlsAboveNavigation: buttons.every((button) => {
            const rect = button.getBoundingClientRect();
            return rect.top >= topbar.bottom && rect.bottom <= nav.top + 1;
          }),
          controlsReceivePointer: buttons.every((button) => {
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2,
            ));
          }),
          controlCount: buttons.length,
        };
      }),
    )
    .toEqual({
      navigationAtViewportBottom: true,
      controlsAboveNavigation: true,
      controlsReceivePointer: true,
      controlCount: 3,
    });
}

async function assertAtScrollPositions(page: Page) {
  for (const position of ['start', 'middle', 'end'] as const) {
    await page.evaluate((position) => {
      const maximum = document.documentElement.scrollHeight - innerHeight;
      window.scrollTo(
        0,
        position === 'start' ? 0 : position === 'end' ? maximum : maximum / 2,
      );
    }, position);
    await assertControlsUncovered(page);
  }
  // Trial clicks perform Playwright's actual actionability/hit-testing checks,
  // without saving or changing the persisted inspection during layout checks.
  await page
    .getByRole('button', { name: 'Tussentijds opslaan', exact: true })
    .click({ trial: true });
  // This persisted draft has unassessed required checkpoints. R02 keeps the
  // next-weld action visibly reachable but correctly prevents advancing.
  await expect(page.getByRole('button', { name: 'Opslaan en volgende las', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Opslaan en volgende las', exact: true })).toBeDisabled();
}

async function assertMobileWorkQueueReachable(page: Page) {
  const queue = page.getByRole('list', {
    name: 'Taken die aandacht nodig hebben',
  });
  await expect(queue).toBeVisible();
  await expect(page.locator('.wi-work-queue-table')).toBeHidden();
  // A new draft is normally behind urgent repairs in the prioritised queue.
  // Check all initial cards, then find the specific saved weld across all loaded batches.
  await expect(queue.getByRole('listitem').first()).toBeVisible();
  await expect
    .poll(() => queue.evaluate((list) => {
      const bounds = list.getBoundingClientRect();
      const tasks = [...list.querySelectorAll('.wi-work-task')];
      const fields = [...list.querySelectorAll(
        'a, .wi-work-task-project, .wi-work-task-status',
      )];
      return {
        listWithinViewport: bounds.left >= 0 && bounds.right <= innerWidth,
        noHorizontalScrollNeeded:
          list.scrollWidth <= list.clientWidth + 1 &&
          tasks.every((task) => task.scrollWidth <= task.clientWidth + 1),
        completeFieldBounds: fields.every((field) => {
          const card = field.closest('.wi-work-task')!.getBoundingClientRect();
          const fieldBounds = field.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(field);
          return fieldBounds.left >= card.left &&
            fieldBounds.right <= card.right &&
            [...range.getClientRects()].every((rect) =>
              rect.left >= card.left && rect.right <= card.right,
            );
        }),
      };
    }))
    .toEqual({
      listWithinViewport: true,
      noHorizontalScrollNeeded: true,
      completeFieldBounds: true,
    });

  for (const task of await queue.getByRole('listitem').all()) {
    await expect(task.locator('.wi-work-task-status')).not.toHaveText('Status');
    for (const link of await task.getByRole('link').all()) {
      await link.evaluate((element) => element.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      }));
      await expect.poll(() => link.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const topbar = document.querySelector('.topbar')!.getBoundingClientRect();
        const nav = document.querySelector('.mobile-tabbar')!.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth &&
          bounds.top >= topbar.bottom && bounds.bottom <= nav.top &&
          element.contains(document.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
          ));
      })).toBe(true);
      await link.click({ trial: true });
    }
  }
}

test('mobile navigation leaves persisted inspection controls and final page content reachable', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/login');
  await page.getByRole('button', { name: 'Inloggen met wachtwoord', exact: true }).click();
  await page.getByLabel('E-mail', { exact: true }).fill('e2e-admin@example.com');
  // This account exists only in the disposable PostgreSQL seed.
  await page.getByLabel('Wachtwoord', { exact: true }).fill('QualityOnly!2026');
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click();
  await expect(page.locator('.app-shell')).toBeVisible();

  const created = await page.request.post(`${API}/projects/${PROJECT}/welds`, {
    headers: { 'Idempotency-Key': 'e2e-mobile-layout-weld' },
    data: {
      weld_no: 'E2E-MOBIEL-001',
      execution_class: 'EXC2',
      template_id: TEMPLATE,
      status: 'niet_gecontroleerd',
      client_request_id: 'e2e-mobile-layout-weld',
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const weld = await created.json();
  expect(weld.id).toBeTruthy();
  const inspectionPath = `${API}/projects/${PROJECT}/welds/${weld.id}/inspection`;
  const inspectionRoute = `/projecten/${PROJECT}/lassen/${weld.id}/inspectie`;
  await page.goto(inspectionRoute);
  const remarks = page.getByRole('textbox', {
    name: 'Algemene opmerkingen',
    exact: true,
  });
  const note =
    'Bewaarde inspectie voor controle van bereikbare mobiele opslagknoppen.';
  await remarks.fill(note);
  const saving = page.waitForResponse(
    (response) =>
      response.url() === inspectionPath && response.request().method() === 'PUT',
  );
  await page
    .getByRole('button', { name: 'Tussentijds opslaan', exact: true })
    .click();
  const saved = await saving;
  expect(saved.ok(), await saved.text()).toBe(true);
  const persisted = await saved.json();
  expect(persisted.persisted).toBe(true);
  expect(persisted.revision).toBeTruthy();
  expect(persisted.overall_status).toBe('niet_gecontroleerd');
  await page.reload();
  await expect(remarks).toHaveValue(note);
  await expect(page.getByText('Opgeslagen versie', { exact: true })).toBeVisible();

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 950, height: 700 },
    { width: 1023, height: 768 },
  ]) {
    await test.step(`uncovered save controls at ${viewport.width}px`, async () => {
      await page.setViewportSize(viewport);
      await expect(page.locator('.wi-next-note')).toContainText('Naar punt 1');
      await assertAtScrollPositions(page);
      if (viewport.width <= 390) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: testInfo.outputPath(`r02-inspection-${viewport.width}-initial.png`), animations: 'disabled' });
        const resultButtons = page.locator('.wi-result-buttons');
        // A visible viewport rectangle can still be covered by the sticky save
        // bar. Center the actual controls and wait for the scroll to paint.
        await resultButtons.evaluate((element) => element.scrollIntoView({
          block: 'center', inline: 'nearest', behavior: 'instant',
        }));
        await page.evaluate(() => new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ));
        await expect.poll(() => resultButtons.evaluate((element) => {
          const top = document.querySelector('.topbar')!.getBoundingClientRect().bottom;
          const bottom = document.querySelector('.wi-inspection-actions')!.getBoundingClientRect().top;
          return [...element.querySelectorAll('button')].every((button) => {
            const box = button.getBoundingClientRect();
            return box.top >= top && box.bottom <= bottom &&
              button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          });
        })).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`r02-inspection-${viewport.width}-criterion.png`), animations: 'disabled' });
      }
    });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertControlsUncovered(page);
  await page.screenshot({
    path: testInfo.outputPath('mobile-inspection-save-390.png'),
    animations: 'disabled',
  });

  await test.step('content-sized navigation remains clear when its height changes without a resize', async () => {
    const nav = page.getByRole('navigation', { name: 'Mobiele hoofdnavigatie' });
    const initialHeight = (await nav.boundingBox())!.height;
    // Chromium has no physical iPhone safe area. Increase the real padding by
    // an equivalent inset, without replacing the application's height variable.
    const insetStyle = await page.addStyleTag({
      content: '.wi-r01 .mobile-tabbar { padding-bottom: 34px !important; }',
    });
    await expect
      .poll(async () => (await nav.boundingBox())!.height)
      .toBeGreaterThan(initialHeight + 20);
    await expect(page.locator('.wi-next-note')).toContainText('Naar punt 1');
    await assertAtScrollPositions(page);
    const insetHeight = (await nav.boundingBox())!.height;
    const textStyle = await page.addStyleTag({
      content: '.wi-r01 .mobile-tab { font-size: 20px !important; }',
    });
    await expect
      .poll(async () => (await nav.boundingBox())!.height)
      .toBeGreaterThan(insetHeight + 8);
    await expect(page.locator('.wi-next-note')).toContainText('Naar punt 1');
    await assertAtScrollPositions(page);
    await textStyle.evaluate((element) => element.remove());
    await insetStyle.evaluate((element) => element.remove());
    await expect
      .poll(async () => Math.abs((await nav.boundingBox())!.height - initialHeight))
      .toBeLessThan(1);
  });

  await page.goto('/dashboard');
  await expect(
    page.getByRole('heading', {
      name: 'Vandaag aandacht nodig',
      exact: true,
    }),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    await test.step(`complete work queue and reachable actions at ${viewport.width}px`, async () => {
      await page.setViewportSize(viewport);
      await assertMobileWorkQueueReachable(page);
      const search = page.getByRole('searchbox', { name: 'Zoek op lasnummer of project' });
      await search.fill('e2e-mobiel-001');
      const target = page.getByRole('list', {name:'Taken die aandacht nodig hebben'})
        .getByRole('link', {name:'E2E-MOBIEL-001',exact:true});
      await expect(target).toBeVisible();
      await expect(target).toHaveAttribute('href', new RegExp(weld.id));
      await target.click({trial:true});
      await assertMobileWorkQueueReachable(page);
      await search.clear();
    });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: testInfo.outputPath('mobile-work-overview-390.png'),
    animations: 'disabled',
  });
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect
    .poll(() => page.evaluate(() => {
      const content = document
        .querySelector('.page-canvas > .wi-page')!
        .getBoundingClientRect();
      const nav = document
        .querySelector('.mobile-tabbar')!
        .getBoundingClientRect();
      return content.bottom <= nav.top;
    }))
    .toBe(true);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('.wi-work-queue-table')).toBeVisible();
  await expect(page.getByRole('list', {
    name: 'Taken die aandacht nodig hebben',
  })).toBeHidden();
  await page.goto(inspectionRoute);
  await expect(page.getByText('Opgeslagen versie', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Mobiele hoofdnavigatie' }),
  ).toBeHidden();
  await page
    .getByRole('button', { name: 'Tussentijds opslaan', exact: true })
    .click({ trial: true });
  const unchanged = await page.request.get(inspectionPath);
  expect(unchanged.ok(), await unchanged.text()).toBe(true);
  expect((await unchanged.json()).revision).toBe(persisted.revision);
  expect(errors).toEqual([]);
});
