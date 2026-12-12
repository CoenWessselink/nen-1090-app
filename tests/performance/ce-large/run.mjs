import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build,preview} from 'vite';
import {chromium} from 'playwright';
import react from '@vitejs/plugin-react';
import {testImage} from './test-image.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../../..');
const output=path.resolve(process.argv[2]||'benchmark-results'),dist=await mkdtemp(path.join(tmpdir(),'weld-bench-'));
await mkdir(output,{recursive:true});
const fixture=path.join(here,'services.js');
const plugin={name:'benchmark-data',enforce:'pre',transform(code,id){
  if(!id.endsWith('/CeReportPrintPage.tsx'))return;
  for(const name of ['@/api/ceAggregateApi','@/api/settings','@/api/workflow','@/app/session/SessionContext'])code=code.replaceAll('"'+name+'"',JSON.stringify(fixture));
  return code;
}};
const config={configFile:false,root:here,publicDir:false,plugins:[plugin,react()],resolve:{alias:{'@':path.join(root,'src')}},logLevel:'error',build:{outDir:dist}};
let browser,server;
try{
  await build(config);
  server=await preview({...config,preview:{host:'127.0.0.1',port:0}});const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  const runs=[],photos=Array.from({length:40},(_,i)=>testImage(i));
  for(let i=0;i<3;i++){
    const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    // The isolated benchmark deliberately disables Vite's public directory.
    await page.route('**/weldinspect-logo.svg',r=>r.fulfill({contentType:'image/svg+xml',path:path.join(root,'public/weldinspect-logo.svg')}));
    await page.route('**/fixture-photo.png*',r=>r.fulfill({contentType:'image/png',body:photos[Number(new URL(r.request().url()).searchParams.get('i'))]}));
    const start=performance.now();
    await page.goto(url);await page.locator('html[data-ce-report-ready="1"]').waitFor({state:'attached',timeout:12000}).catch(async e=>{throw Error([e.message,errors.join(' '),(await page.locator('body').textContent()).slice(0,1200)].join('\n'));});
    const renderMs=Math.round(performance.now()-start);
    assert.ok((await page.locator('body').textContent()).includes('BENCH-LAS-400'));
    const photoCount=await page.locator('img[src*="fixture-photo"]').evaluateAll(imgs=>new Set(imgs.filter(i=>i.complete&&i.naturalWidth===1024).map(i=>i.src)).size);
    assert.ok(photoCount>=40,'all forty fixture attachments must render: '+photoCount);
    const pdfStart=performance.now(),pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
    const pdfMs=Math.round(performance.now()-pdfStart);assert.deepEqual(errors,[]);
    if(i===2)await writeFile(path.join(output,'WeldInspectPro-400-lassen-40-testbeelden.pdf'),pdf);
    runs.push({renderMs,pdfMs,pdfBytes:pdf.length,uniqueImages:photoCount,chromium:browser.version()});await page.close();
  }
  await writeFile(path.join(output,'metingen.json'),JSON.stringify({welds:400,attachments:40,dataSource:'synthetic, local production build; 40 distinct 1024 × 768 synthetic images',runs},null,2));
  console.log(JSON.stringify(runs));
}finally{await browser?.close();if(server)await new Promise(r=>server.httpServer.close(r));await rm(dist,{force:true,recursive:true});}
