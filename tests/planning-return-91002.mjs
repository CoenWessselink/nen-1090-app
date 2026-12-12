// Run from the Weld app root, using CWS_PLANNING_CHECKOUT for the companion sources.
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const planning=process.env.CWS_PLANNING_CHECKOUT;
assert.ok(planning,'Set CWS_PLANNING_CHECKOUT to the trusted Planning checkout.');
const projectId='16270834-2501-4587-9738-56123adbc759', weldId='a1394bc1-8257-4119-b9ed-78f82ae7009a';
const origin='https://planning-cop.pages.dev', weld='https://app.weldinspectpro.com';
const url=weld+'/projecten/'+projectId+'/lassen/'+weldId+'/inspectie';
const {outputFiles}=await build({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
  import {createRoot} from 'react-dom/client';
  import {BrowserRouter} from 'react-router-dom';
  import {PlanningReturn} from '@/features/welds/PlanningReturn';
  const root=createRoot(document.querySelector('main'));
  window.renderSave=(revision,blocked=false)=>root.render(<BrowserRouter><PlanningReturn
    projectId="${projectId}" weldId="${weldId}" disabled={blocked} canRequest={!blocked}
    saved={revision?{projectId:"${projectId}",weldId:"${weldId}",revision,hash:window.location.hash}:null}/></BrowserRouter>);
  window.renderSave(null,window.blocked);
`},bundle:true,jsx:'automatic',write:false,outfile:'weld.js',alias:{'@':resolve('src')},
  define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
try{
  const context=await browser.newContext({serviceWorkers:'block'});
  const calls=[],errors=[];
  let disabled=false, status='conform', reply=200, mismatch=false, review=false;
  context.on('page',page=>{page.setDefaultTimeout(4500);page.on('pageerror',e=>console.error(e.message)||errors.push(e.message))});
  const headers={'Cross-Origin-Opener-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; connect-src 'self'; frame-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"};
  await context.route('**/*',route=>{
    const incoming=new URL(route.request().url()), {pathname}=incoming;
    if(incoming.origin===origin){
      if(pathname==='/')return route.fulfill({headers,contentType:'text/html',body:`<meta charset="utf-8"><body>
        <script src="/js/core/dayplanning_model.js"></script>
        <script src="/js/core/dayplanning_dialogs.js"></script>
        <script>
          window.company='A';
          window.CWSCompany={get:()=>({companyId:window.company,email:'planner@example.test'})};
          const state={projects:{byId:{P1:{id:'P1',name:'QA'}}},settings:{tables:{}},planningAssignments:[]};
          window.CWS={getState:()=>state,departments:{list:()=>[{id:'PR',name:'Productie'}]}};
          window.CWS_InteractivePlanning={canEditDepartment:()=>true};
          CWS_DayPlanningDialogs.openAssignment({projectId:'P1',departmentId:'PR',date:'2026-12-17',title:'Montage',
            requirements:[{id:'condition',label:'Weld',type:'weld-inspection',critical:true,status:'pending',url:'${url}'}]});
        </script>`});
      if(['/js/core/dayplanning_model.js','/js/core/dayplanning_dialogs.js','/js/core/weld-return.html','/js/core/weld-return.js'].includes(pathname)){
        assert.equal(incoming.search,'');assert.equal(incoming.hash,'');
        return route.fulfill({headers,contentType:pathname.endsWith('html')?'text/html':'text/javascript',body:readFileSync(resolve(planning,pathname.slice(1)))});
      }
    }
    if(incoming.origin===weld){
      if(incoming.href===url)return route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><main></main><script>window.blocked='+disabled+'</script><script src="/weld.js"></script>'});
      if(pathname==='/weld.js')return route.fulfill({contentType:'text/javascript',body:outputFiles.find(f=>f.path.endsWith('.js')).text});
      if(pathname==='/api/v1/projects/'+projectId+'/welds/'+weldId+'/inspection'){
        calls.push(route.request().method());
        return route.fulfill({status:reply,json:reply===200?{persisted:true,revision:'demo',review_required:review,overall_status:status,project_id:projectId,weld_id:mismatch?projectId:weldId,notes:'not-for-planning'}:{detail:'forbidden'}});
      }
    }
    return route.abort();
  });
  const page=await context.newPage();await page.goto(origin);
  const indicator=page.locator('[data-weld-feedback]');await expect(indicator).toBeVisible();
  async function launch(){
    const popup=context.waitForEvent('page');
    await page.getByText('Open in WeldInspectPro').click();
    const tab=await popup;await tab.waitForLoadState();
    await expect(tab.getByRole('button')).toBeVisible();
    return tab;
  }
  for(const [code,expected,flag] of [['conform','Conform',false],['defect','Afwijking',false],['conform','Controle nodig',true],['gerepareerd','Gerepareerd',false],['in_control','Nog niet beoordeeld',false]]){
    status=code;review=flag;
    const tab=await launch();
    await tab.getByRole('button').click();
    await expect(indicator).toContainText(expected);
    await expect(page.locator('[name=r-status]')).toHaveValue('pending');
    assert.ok(!(await page.textContent('body')).includes('not-for-planning'));
    if(!tab.isClosed())await tab.close();
    console.log(code,expected,'passed');
  }
  status='conform';
  const automatic=await launch();
  await automatic.getByRole('checkbox').check();
  await automatic.evaluate(()=>window.renderSave('demo',true));
  await expect(automatic.getByRole('button')).toBeDisabled();
  await expect(indicator).toContainText('Wacht op terugmelding');
  await automatic.evaluate(()=>window.renderSave('demo'));
  await expect(indicator).toContainText('Conform');
  await expect(page.locator('[name=r-status]')).toHaveValue('pending');
  await automatic.close();
  const different=await launch();
  await different.evaluate(()=>window.renderSave('demo'));
  await different.getByRole('checkbox').check();
  await different.evaluate(()=>window.renderSave('old-revision'));
  await expect(different.getByRole('status')).toContainText('Status niet beschikbaar');
  await expect(different.getByRole('checkbox')).not.toBeChecked();
  await expect(indicator).toContainText('Wacht op terugmelding');
  await different.close();
  console.log('Opt-in save, same revision, busy and newer revision passed');
  disabled=true;
  const busy=await launch();
  await expect(busy.getByRole('button')).toBeDisabled();await busy.close();
  disabled=false;
  for(const [http,wrong] of [[403,false],[200,true]]){
    reply=http;mismatch=wrong;
    const tab=await launch();await tab.getByRole('button').click();
    await expect(tab.getByRole('status')).toContainText('Status niet beschikbaar');
    await expect(indicator).toContainText('Wacht op terugmelding');
    await tab.close();
  }
  mismatch=false;
  const stale=await launch();
  await page.evaluate(()=>window.company='B');
  await stale.getByRole('button').click();
  await expect(stale.locator('[data-weld-result]')).toBeVisible();
  await expect(indicator).toContainText('Wacht op terugmelding');
  await stale.close();
  const invalid=await context.newPage();await invalid.goto(url+'#cws-planning=invalid.'+weldId);
  await expect(invalid.getByRole('button')).toHaveCount(0);
  assert.deepEqual(errors,[]);assert.deepEqual(calls,Array(10).fill('GET'));
  console.log('Busy, forbidden, ID mismatch, switched company and unknown origin passed');
}finally{await browser.close();}
