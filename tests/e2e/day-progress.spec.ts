import { test, expect } from '@playwright/test';

for (const [width, language] of [[320,'nl'],[390,'de'],[768,'en'],[1440,'nl']] as const) {
  test('day list and inspection progress ' + width + ' ' + language, async ({page, baseURL}) => {
    if (!baseURL || !['127.0.0.1','localhost'].includes(new URL(baseURL).hostname)) throw Error('Run only against local fixtures');
    const project = {id:'p', name:'Productiehal uitbreiding werkplaats', code:'P-001', execution_class:'EXC2', inspection_template_id:'a'};
    const statuses = ['conform', 'defect', 'in_control', 'niet_gecontroleerd'];
    const welds = statuses.map((_,i) => ({id:'w'+i, weld_no:'L-00'+i,location:'Werkplaats'}));
    const inspections = statuses.slice(0,3).map((status,i) => ({weld_id:welds[i].id,checks:[{status}]}));
    const calls: string[] = [];
    const completed: string[] = [];
    // StrictMode can cancel an initial fetch when mounting a component in development.
    page.on('requestfinished', request => {
      if (request.url().includes('/api/v1/')) completed.push(new URL(request.url()).pathname);
    });
    await page.route('**/api/v1/**', route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const send = (json: unknown) => route.fulfill({ json });
      calls.push(request.method() + ' ' + path);
      if (path.endsWith('/auth/me')) return send({email:'tester@example.test',canonical_role:'inspector',tenant_id:'tenant-test',tenant:'Example',name:'Test'});
      if (path.endsWith('/dashboard/work-queue')) return send({
        items: welds.slice(1).reverse().map(w => ({id:w.id, weld_id:w.id, project_id:'p', project_name:project.name, status:statuses[Number(w.id[1])], title:w.weld_no, kind:'inspection',completed_checks:1,total_checks:3})),
        last_saved_inspection:null,counts:{open_inspections:3,nonconformities:1,documents_to_review:0,draft_dossiers:0},
      });
      if (path.endsWith('/projects/p/ce/review')) return send({project_id:'p',status:'draft',blockers:[],requirements:[],release:null});
      if (path.endsWith('/projects/p/ce-aggregate')) return send({project,welds,inspections,attachments:[],materials:[],wps:[],welders:[]});
      if (path.endsWith('/projects/p')) return send(project);
      if (path.endsWith('/projects')) return send({items:[project],total:1,page:1,limit:20});
      return send({items:[],total:0,page:1,limit:20});
    });
    await page.setViewportSize({width,height:820});
    await page.goto('/dashboard?lang=' + language);
    const start = page.locator('.wi-day-start');
    await expect(start).toContainText('L-001');
    await expect(start).toContainText({nl:'Aanbevolen volgende las',de:'Nächste empfohlene Naht',en:'Suggested next weld'}[language]);
    await expect(start.locator('a')).toHaveAttribute('href','/projecten/p/lassen/w1/inspectie?view=repair');
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1);
    expect(await fits()).toBe(true);
    await page.locator('.wi-day-tools select').last().selectOption('resume');
    await expect(start).toContainText('L-002');
    const projectLink = page.locator('.wi-work-queue a[href="/projecten/p/overzicht"]:visible').first();
    await projectLink.click();
    await expect(page.locator('.wi-inspection-summary')).toBeVisible();
    await expect(page.locator('.wi-inspection-summary h2')).toHaveText({nl:'Lasvoortgang',de:'Prüffortschritt der Nähte',en:'Weld inspection progress'}[language]);
    await expect(page.locator('.wi-project-next a')).toHaveAttribute('href','/projecten/p/lassen/w1/inspectie?view=repair');
    await expect(page.locator('.wi-progress-rows a').first()).toHaveAttribute('href','/projecten/p/lassen/w1/inspectie?view=repair');
    for (const [name,n] of [['defects',1],['conform',1],['pending',2]] as const) {
      const button = page.locator('.wi-progress-groups [data-state='+name+']');
      await expect(button.locator('strong')).toHaveText(String(n));
      await button.click();
      await expect(page.locator('.wi-progress-rows li')).toHaveCount(n);
      expect(await fits()).toBe(true);
      const fullyVisible = await page.locator('.wi-inspection-summary').evaluate(el =>
        el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1);
      expect(fullyVisible).toBe(true);
    }
    expect(completed.filter(c => c.endsWith('ce-aggregate'))).toHaveLength(1);
    expect(completed.filter(c => c.endsWith('work-queue'))).toHaveLength(1);
    expect(calls.every(c => c.startsWith('GET '))).toBe(true);
  });
}
