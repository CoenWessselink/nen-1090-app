import { expect, test, type Page } from '@playwright/test';
import { legalFixture } from '../fixtures/legal';
import { catalogueCases, cataloguePlansFixture, catalogueQuoteFixture, trialBillingFixture } from '../fixtures/billing-catalogue';

// Loopback-only UI fixtures. These exercise the checkout review and responsive
// media, not a real account login, provider transaction or bank settlement.
const tenantId = 'c41b1ed3-1d5e-4411-a769-89e70e22bc46';
async function fixture(page: Page, publicCatalogue = false) {
  const checkoutRequests: Record<string, unknown>[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let data: unknown;
    if (path.endsWith('/auth/me')) data = { email:'media@example.test', name:'Demo beheerder', role:'tenant_admin', tenant_id:tenantId, tenant:'Voorbeeldbedrijf · UI-controle' };
    else if (path.endsWith('/billing/current')) data = publicCatalogue ? trialBillingFixture() : {ok:true,tenant_id:tenantId,tenant_name:'Voorbeeldbedrijf · UI-controle',tenant_status:'trial',access_mode:'full_access',revision:1,users_count:1,subscription:{plan_code:'professional',plan_name:'Professional',status:'trial',seats:1,amount_cents:null,currency:'EUR',billing_cycle:'monthly',current_period_start:null,current_period_end:null,trial_ends_at:null,provider_subscription_id:null,revision:1}};
    else if (path.endsWith('/billing/customer/plans')) data = publicCatalogue ? cataloguePlansFixture() : {ok:true,plans:[{billing_cycle:'monthly',unit_amount_cents:4876,pricing_source:'configured'},{billing_cycle:'yearly',unit_amount_cents:49000,pricing_source:'configured'}],terms_url:legalFixture().documents[0].url,legal:legalFixture(),checkout_configured:true,revision:1};
    else if (path.endsWith('/billing/preview')) {
      const body=route.request().postDataJSON();
      if (publicCatalogue) {
        const example = catalogueCases.find(example => example.seats === body.seats && example.cycle === body.billing_cycle);
        if (!example) throw new Error('No catalogue example for this review.');
        return route.fulfill({ status: 200, json: catalogueQuoteFixture(example) });
      }
      const yearly=body.billing_cycle==='yearly';
      const net=yearly?49000:4876,vat=yearly?10290:1024;
      data={ok:true,seats:body.seats,billing_cycle:body.billing_cycle,plan_code:'professional',plan_name:'WeldInspectPro Professional',unit_amount_cents:net,subtotal_cents:net*body.seats,vat_percent:21,vat_cents:vat*body.seats,total_cents:(net+vat)*body.seats,currency:'EUR',pricing_source:'configured',revision:1,legal:legalFixture()};
    } else if (path.endsWith('/billing/payment-methods')) data={ok:true,provider_mode:'test',available:true,methods:[{id:'ideal',name:'iDEAL | Wero',image:null,recurring_method:'directdebit'}],recurring_methods:[{id:'directdebit',name:'SEPA-incasso',image:null}],message:null};
    else if (path.endsWith('/billing/checkout/trial-upgrade')) {
      checkoutRequests.push(route.request().postDataJSON());
      return route.fulfill({ status: 502, json: { detail: 'Controlled UI fixture: no provider request.' } });
    }
    else return route.fulfill({status:501,json:{detail:`No media display fixture: ${path}`}});
    return route.fulfill({status:200,json:data});
  });
  return checkoutRequests;
}
test.beforeEach(({baseURL})=>{
  if(!baseURL || !['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname)) throw new Error('Checkout display fixtures only run on loopback.');
});
for (const width of [1440,390,320]) {
  test(`checkout total, explicit consent and media remain usable at ${width}px`, async ({page},testInfo)=>{
    await page.setViewportSize({width,height:1000});
    await fixture(page);
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/billing');
    await page.getByRole('button',{name:'Bedrag controleren',exact:true}).click();
    await expect(page.getByText('iDEAL | Wero',{exact:true})).toBeVisible();
    const pay=page.getByRole('button',{name:/Betaal .* via Mollie/});
    await expect(pay).toContainText('59,00');
    await expect(pay).toBeDisabled();
    await page.getByRole('checkbox',{name:/Ik ga akkoord/}).check();
    await expect(pay).toBeDisabled();
    await page.getByRole('checkbox',{name:/Ik geef toestemming/}).check();
    await expect(pay).toBeDisabled();
    await page.getByRole('checkbox',{name:/Ik bestel voor mijn beroep/}).check();
    await expect(pay).toBeEnabled();
    await page.getByRole('radio',{name:'Jaarlijks',exact:true}).check();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button',{name:'Bedrag controleren',exact:true}).click();
    await expect(pay).toContainText('592,90');
    await expect(pay).toBeDisabled();
    await expect(page.getByRole('checkbox',{name:/Ik ga akkoord/})).not.toBeChecked();
    await expect(page.getByRole('checkbox',{name:/Ik geef toestemming/})).not.toBeChecked();
    await expect(page.getByRole('checkbox',{name:/Ik bestel voor mijn beroep/})).not.toBeChecked();
    const photo=page.locator('.wi-checkout-heading img');
    await expect.poll(()=>photo.evaluate((image)=> (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const checkbox of await page.getByRole('checkbox').all()) {
      expect((await checkbox.boundingBox())!.width).toBeGreaterThanOrEqual(16);
    }
    const legalLabel = page.locator('.customer-checkbox').filter({ has: page.getByRole('checkbox', { name: /Ik ga akkoord/ }) });
    expect(await legalLabel.evaluate((label) => {
      const bounds = label.getBoundingClientRect();
      return [...label.querySelectorAll('a')].every((link) => [...link.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1));
    })).toBe(true);
    expect(await page.locator('.customer-summary > div:last-child strong').evaluate((amount) => {
      const range = document.createRange(); range.selectNodeContents(amount);
      return range.getClientRects().length;
    })).toBe(1);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:testInfo.outputPath(`checkout-${width}.png`),fullPage:true});
    expect(errors).toEqual([]);
  });
}
for (const language of ['nl', 'de', 'en'] as const) {
  const words = {
    nl: { review: 'Bedrag controleren', inclusive: 'Inclusief btw', locale: 'nl-NL', width: 1440 },
    de: { review: 'Betrag prüfen', inclusive: 'Inklusive MwSt.', locale: 'de-DE', width: 390 },
    en: { review: 'Check amount', inclusive: 'Including VAT', locale: 'en-GB', width: 320 },
  }[language];
  for (const example of catalogueCases.filter(example => example.seats === 20)) {
    test(`public catalogue ${language}: 20 ${example.cycle} seats retain the inclusive price through consent`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: words.width, height: 1000 });
      const requests = await fixture(page, true);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`/billing?seats=20&cycle=${example.cycle}&lang=${language}`);
      await page.getByRole('button', { name: words.review, exact: true }).click();
      const money = (cents: number) => new Intl.NumberFormat(words.locale, { style: 'currency', currency: 'EUR' }).format(cents / 100);
      const summary = page.locator('.customer-review .customer-summary');
      await expect(summary.locator('> div:nth-child(2) dd')).toHaveText(`20 × ${money(example.unitGross)}${words.inclusive}`);
      await expect(summary.locator('> div:nth-child(4) dd')).toHaveText(money(example.subtotal));
      await expect(summary.locator('> div:nth-child(5) dd')).toHaveText(money(example.vat));
      await expect(summary.locator('> div:last-child dd')).toHaveText(money(example.total));
      const pay = page.getByRole('button', { name: /Mollie/ });
      await expect(pay).toBeDisabled();
      for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
      await expect(pay).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(words.width);
      await page.screenshot({ path: testInfo.outputPath(`catalogue-${language}-${example.cycle}.png`), fullPage: true });
      await pay.click();
      await expect.poll(() => requests.length).toBe(1);
      expect(requests[0]).toMatchObject({ seats: 20, billing_cycle: example.cycle,
        expected_total_cents: example.total, expected_revision: 1, language,
        accepted_terms: true, accepted_recurring_payment: true, accepted_business_order: true });
      expect(errors).toEqual([]);
    });
  }
}

test('a mismatched gross quote cannot reach payment consent', async ({ page }) => {
  await fixture(page, true);
  await page.route('**/api/v1/billing/preview', route => route.fulfill({ status: 200,
    json: { ...catalogueQuoteFixture(catalogueCases[2]), subtotal_cents: 97520 } }));
  await page.goto('/billing?seats=20&cycle=monthly&lang=nl');
  await page.getByRole('button', { name: 'Bedrag controleren', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('De facturatiegegevens zijn onvolledig of sluiten niet aan.');
  await expect(page.getByRole('button', { name: /Mollie/ })).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

for (const initialChoice of ['', '&billing_cycle=yearly&cycle=yearly&seats=1']) {
  test(`billing choice survives profile rejection, reload and language changes${initialChoice ? ' with legacy aliases' : ''}`, async ({ page }, testInfo) => {
    await fixture(page, true);
    const trial = trialBillingFixture();
    await page.route('**/api/v1/billing/current', route => route.fulfill({ status: 200,
      json: { ...trial, subscription: { ...trial.subscription, billing_cycle: 'yearly' } } }));
    const checkoutRequests: Record<string, unknown>[] = [];
    await page.route('**/api/v1/billing/checkout/trial-upgrade', route => {
      checkoutRequests.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: { detail: {
        code: 'BILLING_PROFILE_INCOMPLETE', message: 'Vul eerst de bedrijfsgegevens aan.',
      } } });
    });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const retained = new URLSearchParams({
      payment_id: 'local-ui-payment-reference', token: 'opaque+token/value',
      receipt: 'receipt/reference?part=1', source: 'trial-profile-check',
    });
    retained.append('tag', 'one');
    retained.append('tag', 'two');
    const assertUrl = (language: string, seats: string) => {
      const url = new URL(page.url());
      expect(url.searchParams.get('lang')).toBe(language);
      expect(url.searchParams.get('billing_cycle') || url.searchParams.get('cycle')).toBe('monthly');
      expect(url.searchParams.get('seats')).toBe(seats);
      for (const key of new Set(retained.keys())) {
        expect(url.searchParams.getAll(key)).toEqual(retained.getAll(key));
      }
      expect(url.hash).toBe('#order-review');
    };
    await page.goto(`/billing?lang=nl&${retained}${initialChoice}#order-review`);
    await expect(page.locator('input[type=radio][value=yearly]')).toBeChecked();
    await page.getByRole('radio', { name: 'Maandelijks', exact: true }).check();
    await page.getByRole('spinbutton').fill('3');
    await page.getByRole('button', { name: 'Bedrag controleren', exact: true }).click();
    const pay = page.getByRole('button', { name: /Mollie/ });
    await expect(pay).toContainText('177,00');
    for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.check();
    await pay.click();
    await expect.poll(() => checkoutRequests.length).toBe(1);
    await expect(page.getByRole('alert')).toBeVisible();
    expect(checkoutRequests[0]).toMatchObject({ seats: 3, billing_cycle: 'monthly', expected_total_cents: 17700 });

    await page.reload();
    await expect(page.locator('input[type=radio][value=monthly]')).toBeChecked();
    await expect(page.getByRole('spinbutton')).toHaveValue('3');
    assertUrl('nl', '3');
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Bedrag controleren', exact: true }).click();
    await expect(pay).toContainText('177,00');
    await expect(pay).toBeDisabled();
    for (const checkbox of await page.getByRole('checkbox').all()) await expect(checkbox).not.toBeChecked();

    await page.locator('.wip-language-select select').first().selectOption('de');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('input[type=radio][value=monthly]')).toBeChecked();
    await expect(page.getByRole('spinbutton')).toHaveValue('3');
    await page.getByRole('spinbutton').fill('20');
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    assertUrl('de', '20');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('input[type=radio][value=monthly]')).toBeChecked();
    await expect(page.getByRole('spinbutton')).toHaveValue('20');
    await page.getByRole('button', { name: 'Betrag prüfen', exact: true }).click();
    await expect(pay).toContainText('1.180,00');
    await expect(pay).toBeDisabled();
    await page.locator('.wip-language-select select').first().selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    assertUrl('en', '20');
    await page.reload();
    await expect(page.locator('input[type=radio][value=monthly]')).toBeChecked();
    await expect(page.getByRole('spinbutton')).toHaveValue('20');
    await page.getByRole('button', { name: 'Check amount', exact: true }).click();
    await expect(pay).toContainText('1,180.00');
    await expect(pay).toBeDisabled();
    for (const checkbox of await page.getByRole('checkbox').all()) await expect(checkbox).not.toBeChecked();
    expect(checkoutRequests).toHaveLength(1);
    expect(errors).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('billing-choice-after-reload.png'), fullPage: true });
  });
}

test('help video waits for a user action and has an accessible sound control',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  await fixture(page);
  await page.goto('/help');
  const video=page.locator('video');
  await expect(video).toHaveAttribute('preload','none');
  await expect(video).not.toHaveAttribute('autoplay','');
  await expect(page.getByRole('button',{name:'Afspelen met geluid'})).toBeVisible();
  await expect(video.locator('track')).toHaveAttribute('srcLang','nl');
  expect(await video.evaluate((element)=>(element as HTMLVideoElement).paused)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:testInfo.outputPath('help-video-mobile.png'),fullPage:true});
  await page.getByRole('button',{name:'Afspelen met geluid'}).click();
  await expect.poll(()=>video.evaluate((element)=>(element as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
  const playback=await video.evaluate((element)=>{
    const media=element as HTMLVideoElement;
    return {duration:media.duration,muted:media.muted,volume:media.volume,paused:media.paused,error:media.error?.code ?? null};
  });
  expect(playback.duration).toBeCloseTo(40,0);
  expect(playback.muted).toBe(false);
  expect(playback.volume).toBeGreaterThan(0);
  expect(playback.paused).toBe(false);
  expect(playback.error).toBeNull();
  await video.evaluate((element)=>(element as HTMLVideoElement).pause());
});
