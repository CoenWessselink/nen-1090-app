// Run from the repository root with esbuild, React and Playwright installed.
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const {outputFiles}=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client';
    import {StrictMode} from 'react';
    import {BrowserRouter,Routes,Route,useLocation} from 'react-router-dom';
    import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
    import {MobileProjectsPage} from '@/features/mobile/MobileProjectsPage';
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const Target=()=> <output>{useLocation().state.returnTo}</output>;
    createRoot(document.querySelector('main')).render(<StrictMode><QueryClientProvider client={client}>
      <BrowserRouter><Routes><Route path="/projecten" element={<MobileProjectsPage/>}/>
      <Route path="/projecten/:id/overzicht" element={<Target/>}/></Routes></BrowserRouter>
    </QueryClientProvider></StrictMode>);
  `},bundle:true,jsx:'automatic',write:false,outfile:'picker.js',alias:{'@':resolve('src')},
  define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture',setup(builder){
    builder.onResolve({filter:/^@\/(hooks\/useAccess|api\/projects|api\/workflow)$/},args=>({path:args.path,namespace:'fixture'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
      export const useAccess=()=>false;
      export const deleteProject=()=>{throw Error('read only')};
      export const getProjectWelds=getUnavailable,getDossierReview=getUnavailable;
      function getUnavailable(){ throw Error('missing fixture summary'); }
      export const getProjects=async ({search,status})=>{
        const items=['Hal Noord','Hal Zuid','Montage'].map((name,i)=>({
          name,id:'p'+i,projectnummer:'P0'+i,client_name:'Staal',status:'concept',
          summary:{inspections:{total:0,assessed:0,rejected:0},dossier:{status:'open'}}
        })).filter(p=>(!status||status===p.status)&&[p.name,p.client_name,p.projectnummer].join(' ').toLowerCase().includes(search.toLowerCase()));
        return {items,page:1,total:items.length,limit:20};
      };
    `}));
  }}]
});
const bundle=ext=>outputFiles.find(f=>f.path.endsWith(ext))?.text||'';
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
try{
 for(const width of [1366,390]){
  const page=await browser.newPage({viewport:{width,height:820}});
  const failures=[];page.on('pageerror',e=>failures.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://weld.test')return route.abort();
    if(url.pathname==='/cws/project-search.js')return route.fulfill({body:readFileSync('public/cws/project-search.js'),contentType:'text/javascript'});
    if(url.pathname==='/picker.js')return route.fulfill({body:bundle('.js'),contentType:'text/javascript'});
    if(url.pathname!=='/projecten')return route.fulfill({status:404,body:''});
    return route.fulfill({body:'<meta charset="utf-8"><style>body{font:14px Inter,Arial,sans-serif;color:#142d46}.wi-workflow-header .wi-workflow-heading-photo{display:none!important}'+bundle('.css')+'</style><main></main><script src="/cws/project-search.js"></script><script src="/picker.js"></script>',contentType:'text/html'});
  });
  await page.goto('https://weld.test/projecten?status=concept&q=Montage');
  const picker=page.locator('cws-project-search'),input=picker.getByRole('combobox');
  await expect(input).toHaveValue('Montage');
  await input.focus();await page.keyboard.type('Hal');
  await expect(picker.getByRole('option')).toHaveCount(2);
  await input.press('Escape');
  await expect(input).toHaveValue('Montage');
  await expect(page).toHaveURL(/q=Montage/);
  await picker.getByRole('button').click();
  await expect(picker.getByRole('option')).toHaveCount(3);
  await page.keyboard.type('Hal');
  await expect(picker.getByRole('option')).toHaveCount(2);
  await input.press('ArrowDown');await input.press('ArrowDown');
  await expect(picker.getByRole('option',{selected:true})).toContainText('Zuid');
  await expect(page.getByRole('link',{name:/P02/})).toHaveCount(0);
  await expect(page.getByRole('link',{name:/P01/}).first()).toBeVisible();
  await page.screenshot({path:'picker-'+width+'.png'});
  await expect(picker.getByRole('option',{selected:true})).toContainText('Zuid');
  await input.press('Enter');
  await expect(page).toHaveURL(/projecten\/p1\/overzicht$/);
  await expect(page.locator('output')).toHaveText('/projecten?status=concept&q=Hal');
  await page.goBack();await expect(input).toHaveValue('Hal');
  await input.focus();
  await page.keyboard.type('P00');
  await expect(picker.getByRole('option')).toHaveCount(1);
  await picker.getByRole('option').first().click();
  await expect(page).toHaveURL(/projecten\/p0\/overzicht$/);
  expect(failures).toEqual([]);await page.close();console.log(width,'passed');
 }
} finally {await browser.close();}
