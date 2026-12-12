import { test, expect, type Page } from '@playwright/test';

// These display fixtures never contact an email provider. The API repository
// verifies actual role, membership, expiry and delivery decisions in PostgreSQL.
const project = '53e04514-0f20-4a2d-b004-a51e0b0cb01f';
const membership = '407969df-a3a6-42ff-807f-8db729087e36';
const invitation = '6ed5b25e-56be-4f69-be09-e9e51be49b5b';
const entry = '/projecten/uitnodiging/' + invitation;
const overview = '/projecten/' + project + '/overzicht';

async function fixture(page: Page, role = 'tenant_admin', status = 200) {
  const submitted: unknown[] = [];
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return role === 'guest'
      ? route.fulfill({ status: 401, json: {detail: 'Login required'} })
      : route.fulfill({ json: {email: 'ed@example.test', role, tenant_id: 'test', tenant: 'Demo staalbouw'} });
    if (path.endsWith('/auth/refresh')) return route.fulfill({ status: 401, json: {} });
    if (path.endsWith('/team/users')) {
      const row = {user_id:'u1', tenant_user_id:membership, name:'Ben', email:'ben.voorbeeld-met-lang-adres@staalbouw.example.test',
        status:'active', role:'viewer', created_at:null};
      return route.fulfill({json:{ok:true, users:[row,
        {...row, tenant_user_id:'self', email:'ed@example.test'},
        {...row, tenant_user_id:'former', status:'deactivated'},
      ]}});
    }
    if (path.endsWith('/projects/' + project + '/invitations')) {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({status, json: status === 202 ? {
        status:'accepted_by_provider', expires_at:'2026-12-19T12:00:00Z',
      } : {detail:'PROJECT_INVITATION_FAILED'}});
    }
    if (path.endsWith('/project-invitations/' + invitation))
      return route.fulfill({status, json:status === 200 ? {project_id:project} : {detail:'PROJECT_INVITATION_UNAVAILABLE'}});
    if (path.endsWith('/projects/' + project)) return route.fulfill({json:{id:project, code:'W-17', name:'Hal Noord'}});
    if (path.endsWith('/assemblies')) return route.fulfill({json:[]});
    if (path.endsWith('/ce-aggregate')) return route.fulfill({json:{welds:[],inspections:[]}});
    if (path.endsWith('/ce/review')) return route.fulfill({json:{status:'draft',requirements:[],blockers:[]}});
    return route.fulfill({status:404,json:{}});
  });
  return submitted;
}

for (const [width, lang, label] of [[1440,'nl','Collega uitnodigen'],[390,'en','Invite a colleague'],[320,'de','Kollegen einladen']] as const) {
  test('project invite in ' + lang + ' at ' + width, async({page},info) => {
    await page.setViewportSize({width,height:820});
    const submitted = await fixture(page, 'tenant_admin', 202);
    await page.goto(overview + '?lang=' + lang);
    await page.getByRole('button',{name:label}).click();
    const modal = page.getByRole('dialog');
    await expect(modal.locator('option')).toHaveCount(2);
    await modal.locator('select').selectOption(membership);
    const recipient = modal.locator('#wi-invitation-recipient');
    await expect(recipient).toContainText('ben.voorbeeld-met-lang-adres@staalbouw.example.test');
    await expect(recipient).toContainText(/Lezer|Viewer|Leser/);
    expect(await recipient.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await modal.locator('textarea').fill('Review the assembly.');
    await expect(modal.locator('form')).toBeInViewport();
    expect(await modal.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path:info.outputPath('weld-invite-' + width + '.png')});
    await modal.locator('button[type=submit]').click();
    await expect(modal.getByRole('status')).toContainText('2026');
    expect(submitted).toEqual([{membership_id:membership, message:'Review the assembly.'}]);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
  });
}

test('recipient sees the named project without edit actions', async({page})=>{
  await fixture(page,'viewer');
  await page.goto(entry);
  await expect(page).toHaveURL(new RegExp(overview + '$'));
  await expect(page.getByRole('heading',{name:/Hal Noord/}).first()).toBeVisible();
  await expect(page.getByText('Collega uitnodigen')).toHaveCount(0);
  await expect(page.getByText('Project verwijderen')).toHaveCount(0);
  await expect(page.getByText('Uitgangspunten aanvullen')).toHaveCount(0);
  await expect(page.getByText('Voeg de eerste las toe om het inspectiewerk te starten.')).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Lassen en inspecties bekijken'})).toBeVisible();
  await expect(page.locator('a[href*="/bewerken"]')).toHaveCount(0);
});

test('missing link does not redirect to unrelated project', async({page})=>{
  await fixture(page,'viewer',404);
  await page.goto(entry);
  await expect(page.getByText(/De uitnodiging is niet beschikbaar/)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(entry + '$'));
});

test('guest retains the project link through the login continuation', async({page})=>{
  await fixture(page,'guest');
  await page.goto(entry);
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('next')).toBe(entry);
});

test('failed delivery is reported without automatic resubmission', async({page})=>{
  const submitted = await fixture(page,'tenant_admin',503);
  await page.goto(overview);
  await page.getByRole('button',{name:'Collega uitnodigen'}).click();
  const modal = page.getByRole('dialog');
  await modal.locator('select').selectOption(membership);
  await modal.locator('button[type=submit]').click();
  await expect(modal.getByRole('alert')).toContainText('Verzending niet bevestigd');
  expect(submitted).toHaveLength(1);
});
