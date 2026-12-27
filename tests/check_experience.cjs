// Run against a local web root, loopback Pages preview, or extracted offline files.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const {pages} = require('../content/editions.json');
const questions = require('./questions.json');
const [source,mode='all'] = process.argv.slice(2);
assert(source,'Pass a preview origin or build directory');
const live = /^https?:/.test(source);
const offline = !live && fs.existsSync(path.join(source,pages.catalog.offline));
const base = live ? new URL(source).origin : 'http://127.0.0.1:18993';
assert(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname));
const url = key=>offline ? pathToFileURL(path.resolve(source,pages[key].offline)).href : base+pages[key].route;

async function answer(p,q) {
 await p.evaluate(q=>{
  const field=document.querySelector('#search-input');
  field.value=q;
  field.form.requestSubmit();
 },q);
 await p.waitForFunction(()=>!document.querySelector('#search-status').textContent.includes('正在加载'));
 return p.locator('#search-results a').evaluateAll(links=>links.slice(0,3).map(a=>a.hash.slice(1)));
}
async function testQueries(p) {
 const targetIds=new Set(require('../content/search.json').map(row=>row.anchor));
 const minimum={tune:40,holdout:10,neon:8,extended:16,discovery:16,validation:16,final:16,outside:8};
 assert.deepEqual(Object.keys(questions),Object.keys(minimum));
 const queries=new Set();
 await p.goto(url('catalog'));
 for (const [group,rows] of Object.entries(questions)){
  if(mode==='tune' && group!=='tune') continue;
  let passed=0, first=0;
  for(const [q,...expected] of rows){
   assert(!queries.has(q),'Duplicate question: '+q);
   queries.add(q);
   assert.equal(expected.length===0,group==='outside');
   for(const id of expected) assert(targetIds.has(id),'Unknown expected anchor: '+id);
   const results=await answer(p,q);
   if(group!=='outside') assert(results.length,'No results for '+q);
   if(expected.includes(results[0])) first++;
   if(group==='outside' ? !results.length : results.some(id=>expected.includes(id))) passed++;
   else console.log('miss',q,results);
  }
  console.log(group,passed+'/'+rows.length,'first',first);
  assert(passed>=minimum[group],group+' minimum not met');
 }
 if(mode==='tune') return;
 // Exact technical names, mode switches, and an ambiguous phrase that
 // formerly triggered the access-control rule instead of the cache chapter.
 for(const [q,id] of [['API','tech-api'],['C++','tech-cpp'],['微服务','tech-microservices']]){
  const hits=await answer(p,q);
  assert(hits.includes(id),q+' lost its technical entry');
 }
 await p.selectOption('#search-mode','tech');
 const tech=await answer(p,'微服务');
 assert(tech.includes('tech-microservices') && tech.every(id=>id.startsWith('tech-')));
 await p.selectOption('#search-mode','all');
 assert((await answer(p,'为什么改了程序用户还是看到老页面')).includes('pd-cache'));
}
async function main(){
 const browser=await chromium.launch({channel:process.env.BOOK_TEST_CHANNEL || 'chrome'});
 try {
  const context=await browser.newContext({offline,viewport:{width:390,height:844}});
  const errors=[];
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  if(!offline) await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base) return r.abort();
   if(live) return r.continue();
   const file=path.join(source,u.pathname+(u.pathname.endsWith('/')?'index.html':''));
   return fs.existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404,body:'missing'});
  });
  const p=await context.newPage();
  p.setDefaultTimeout(4500);
  await testQueries(p);
  if(mode==='all') await testReading(context,p);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

async function testReading(context,p) {
 const readStep=async (n,tab=p)=>{
  await tab.waitForFunction(n=>document.querySelector('.route-dock span')?.textContent==='入门 '+n+' / 28',n);
  await tab.waitForFunction(()=>document.querySelector('.guided-chapter')?.contains(document.activeElement));
  const result=await tab.evaluate(()=>{
   const chapter=document.querySelector('.guided-chapter');
   return [location.hash,chapter.id,chapter.getBoundingClientRect().top,chapter.contains(document.activeElement),
           document.documentElement.scrollWidth-innerWidth,location.search];
  });
  assert.equal(result[0],'#'+result[1]);
  assert(result[2]>=-5 && result[2]<350 && result[3] && result[4]<=1 && !result[5],JSON.stringify(result));
 };
 const start=()=>p.locator('.route-start').first().click();
 await p.goto(url('catalog'));
 await p.keyboard.press('/');
 assert(await p.locator('#search-input').evaluate(el=>el===document.activeElement));
 await p.keyboard.type('RAG');
 await p.waitForSelector('#search-results mark');
 await p.keyboard.press('Escape');
 await p.locator('#reading-size').selectOption('medium');
 const previous=await p.evaluate(()=>JSON.stringify(localStorage));
 await start();
 await readStep(1);
 await p.mouse.move(200,480);
 await p.mouse.wheel(0,450);
 await p.waitForTimeout(600);
 const regular=await p.evaluate(()=>Object.keys(localStorage).filter(k=>!k.endsWith(':intro')));
 assert(regular.every(k=>Object.hasOwn(JSON.parse(previous),k)),'guided scroll saved normal progress');
 assert.equal(await p.locator('#reading-size').inputValue(),'medium');
 await p.locator('#reading-size').selectOption('normal');
 for(let i=2;i<=28;i++){
  await p.locator(i===4?'.route-end .route-next':'.route-dock .route-next').click();
  await readStep(i);
  if(i===5){
   const other=await context.newPage();
   await other.goto(p.url());
   assert.equal(await other.locator('.route-dock').count(),0);
   await other.close();
   await p.locator('.route-dock a').first().click();
   await readStep(4);
   await p.locator('.route-dock button').click();
   assert.equal(await p.locator('.route-dock').count(),0);
   await p.goto(url('catalog'));
   assert.match(await p.locator('.route-start').first().innerText(),/第 4 篇/);
   await start();
   await readStep(4);
   await p.locator('.route-dock .route-next').click();
   await readStep(5);
  }
 }
 await p.locator('.route-dock .route-next').click();
 await p.waitForURL(url('catalog'));
 await p.getByText('已读完入门路线',{exact:false}).last().waitFor({state:'visible'});
 await p.goto(url('technology-reference')+'#tech-rag');
 for(const anchor of ['tech-rag','tech-ota','tech-postgresql-decision','tech-vercel-decision']){
  await p.evaluate(id=>location.hash=id,anchor);
  await p.waitForFunction(id=>document.getElementById(id).contains(document.activeElement),anchor);
  const y=await p.locator('#'+anchor).evaluate(el=>el.getBoundingClientRect().top);
  assert(y>=-10 && y<350,'anchor '+anchor+' at '+y);
 }
 await p.locator('.reader-top').click();
 await p.waitForFunction(()=>scrollY<2);
 await p.goto(url('web-apps-and-tech-choices')+'#intro');
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:s=>window.copied=s}}));
 await p.locator('#intro-title .copy-section').click();
 assert.equal(await p.evaluate(()=>window.copied),'https://unclebei.com'+pages['web-apps-and-tech-choices'].route+'#intro-title');
 await p.locator('#reading-size').selectOption('large');
 for(const key of Object.keys(pages)){
  await p.goto(url(key));
  assert.equal(await p.locator('#reading-size').inputValue(),'large');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow: '+key);
  assert.equal(await p.locator('footer #book-license').count(),1);
 }
 const noStorage=await context.newPage();
 noStorage.setDefaultTimeout(5500);
 await noStorage.addInitScript(()=>{
  for(const name of ['sessionStorage','localStorage'])
   Object.defineProperty(window,name,{get(){throw new DOMException('Storage denied','SecurityError');}});
 });
 await noStorage.goto(url('catalog'));
 await noStorage.locator('#intro-route summary').click();
 await noStorage.locator('#intro-route [data-step="4"]').click();
 await readStep(4,noStorage);
 await noStorage.locator('.route-dock .route-next').click();
 await readStep(5,noStorage);
 assert.equal((await answer(noStorage,'RAG'))[0],'tech-rag');
 console.log('28/28 steps, resume, exit, separate tab, denied storage, type size, links, search, 10 mobile pages and 4 deep links passed');
}
