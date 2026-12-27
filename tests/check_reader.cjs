/* Run against a local Pages origin or the directory of an extracted offline book. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

const source = path.join(__dirname, '..', 'content');
const {version, pages} = JSON.parse(fs.readFileSync(path.join(source, 'editions.json')));
const bookmarks = JSON.parse(fs.readFileSync(path.join(source, 'bookmarks.json')));
const search = JSON.parse(fs.readFileSync(path.join(source, 'search.json')));
const [locationArg, output] = process.argv.slice(2);
assert(locationArg, 'Pass a local HTTP origin or an extracted offline directory');
const web = /^https?:\/\//.test(locationArg);
const origin = web ? new URL(locationArg).origin : null;
assert(!web || ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname),
       'Use a local Pages copy for this test');
const mode = web ? '在线' : '离线';
const edition = web ? 'web' : 'file';
const bookPath = (key, id = '') => {
 const page = pages[key];
 const url = web ? origin + page.route : pathToFileURL(path.resolve(locationArg, page.offline)).href;
 return url + (id ? '#' + encodeURIComponent(id) : '');
};
const scopedAliases = Object.entries(bookmarks).flatMap(([key, rules]) =>
 Object.entries(rules).flatMap(([legacy, destination]) => {
  const [route, id] = destination.split('#');
  return route === pages[key].route && legacy !== id ? [{key, legacy, id}] : [];
 }));
const total = Object.values(bookmarks).reduce((count, rules) => count + Object.keys(rules).length, 0);
assert.equal(total, 420);
assert.equal(scopedAliases.length, 33);

function monitor(page) {
 const log = {documents: 0, indexes: 0, scriptErrors: [], forbiddenRequests: 0};
 page.on('request', request => {
  const url = request.url();
  if (request.isNavigationRequest() && request.frame() === page.mainFrame()) log.documents++;
  if (/\/search-v[^/]+\.(?:json|js)$/.test(url)) log.indexes++;
  if (/^https?:/.test(url) && (!web || !url.startsWith(origin + '/'))) log.forbiddenRequests++;
 });
 page.on('pageerror', error => log.scriptErrors.push(error.message));
 return log;
}

function anchorDetails(page, id) {
 return page.evaluate(id => {
  const target = document.getElementById(id);
  if (!target) return {exists: false};
  const rect = target.getBoundingClientRect();
  const outline = document.querySelector('.nav-disclosure');
  const links = [...outline.querySelectorAll('a[href^="#"]')];
  let branch;
  let allDetailsOpen = true;
  for (let node = target; node; node = node.parentElement) {
   branch ??= links.find(link => decodeURIComponent(link.hash.slice(1)) === node.id);
   if (node.tagName === 'DETAILS' && !node.open) allDetailsOpen = false;
  }
  return {
   exists: true,
   visible: target.checkVisibility() && rect.bottom > 0 && rect.top >= -30 && rect.top < Math.min(innerHeight, 350),
   top: Math.round(rect.top),
   focus: target.contains(document.activeElement),
   allDetailsOpen,
   outline: branch?.getAttribute('aria-current') === 'location'
            && !outline.querySelector('.book-nav-current').hidden,
  };
 }, id);
}

async function verifyAnchor(page, id) {
 const summary = await anchorDetails(page, id);
 assert(summary.exists && summary.visible && summary.focus && summary.allDetailsOpen && summary.outline,
        'Expected visible, focused anchor and active outline for ' + id + ': ' + JSON.stringify(summary));
 return summary;
}

async function requireLocation(page, key, id) {
 await page.waitForURL(bookPath(key, id));
 // Focus can precede the final browser scroll and font layout on history traversal.
 // Wait for both conditions; keep the viewport, outline and expansion checks intact.
 await page.evaluate(() => document.fonts.ready.then(() => true));
 try {
  await page.waitForFunction(id => {
   const target = document.getElementById(id);
   if (!target?.contains(document.activeElement)) return false;
   const rect = target.getBoundingClientRect();
   return rect.bottom > 0 && rect.top >= -30 && rect.top < Math.min(innerHeight, 350);
  }, id, {timeout:5000});
 } catch (error) {
  console.error('Unsettled anchor', id, await anchorDetails(page, id));
  throw error;
 }
 return verifyAnchor(page, id);
}

function input(page) { return page.locator('#search-input'); }

async function findSearch(page, words, key, id) {
 await input(page).fill(words);
 await page.waitForFunction(expected => [...document.querySelectorAll('#search-results:not([hidden]) a')]
   .some(a => a.href === expected), bookPath(key, id), {timeout:5000});
}

async function clickResult(page, key, id) {
 const results = page.locator('#search-results a');
 const links = await results.evaluateAll(nodes => nodes.map(node => node.href));
 const number = links.indexOf(bookPath(key, id));
 assert(number >= 0);
 await results.nth(number).click();
 await requireLocation(page, key, id);
}

async function samePageAlias(page, {key, legacy, id}, log) {
 await page.goto(bookPath(key, legacy));
 await page.waitForURL(bookPath(key, id));
 await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
 const summary = await anchorDetails(page, id);
 const submitHandled = await page.locator('#search-form').evaluate(form =>
  !form.dispatchEvent(new Event('submit', {bubbles:true, cancelable:true})));
 return {legacy, id, canonical: page.url() === bookPath(key, id), ...summary,
         submitHandled, documentLoads: log.documents, idleIndexLoads:log.indexes};
}

// These records discuss RAG. The letters in "Storage" are not a match.
const ragTargets = [
 'event-24','tech-vector-search','tech-rag','term-rag','ai-intro','ai-history',
 'ai-retrieval','ai-rag-flow','book-ref-ai-rag-finetune','ai-synthesis',
 'book-extra-ai-retrieval','book-extra-ai-evaluation'
];
async function verifyRag(page) {
 const hrefs = await page.locator('#search-results a').evaluateAll(items=>items.map(a=>a.href));
 const expected = ragTargets.map(id=>{
  const row = search.find(r=>r.anchor===id);
  assert(row, 'Unknown RAG target: '+id);
  return bookPath(row.page,id);
 });
 assert.equal(hrefs[0],bookPath('technology-reference','tech-rag'));
 assert.deepEqual(hrefs.sort(),expected.sort());
}

// With history.scrollRestoration=auto a back traversal can restore the
// pre-click viewport after the reader has focused its deep link. Accept only
// that measured location (with the search control in view) or the anchor.
async function verifySearchReturn(page, key, id, previousY) {
 await page.waitForURL(bookPath(key,id));
 await page.waitForFunction(id=>document.getElementById(id)?.contains(document.activeElement),id);
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 const anchor=await anchorDetails(page,id);
 const view=await page.evaluate(()=>{
  const rect=document.getElementById('search-input').getBoundingClientRect();
  return {mode:history.scrollRestoration, y:scrollY, inputVisible:rect.bottom>0 && rect.top<innerHeight};
 });
 assert(anchor.exists && anchor.focus && anchor.allDetailsOpen && anchor.outline,
        'Lost returned bookmark: '+JSON.stringify(anchor));
 if(anchor.visible) return 'chapter';
 assert(view.mode==='auto' && Math.abs(view.y-previousY)<=2 && view.inputVisible,
        'Unexpected return viewport: '+JSON.stringify({view,previousY,anchor}));
 return 'search';
}

async function searchAlias(page, key, legacy, id, log, details) {
 await page.goto(bookPath(key, legacy));
 await page.waitForURL(bookPath(key, id));
 assert.equal(log.indexes, 0);
 try {
  await findSearch(page, 'RAG', 'technology-reference', 'tech-rag');
 } finally {
  details.status = await page.locator('#search-status').textContent();
  details.resultCount = await page.locator('#search-results a').count();
  details.firstIndexLoads = log.indexes;
 }
 await verifyRag(page);
 assert.equal(details.firstIndexLoads, 1);
 assert(details.status.includes('找到 '+ragTargets.length+' 处'));
 assert.equal(await page.locator('#search-results a').first().evaluate(a => a.href),
              bookPath('technology-reference','tech-rag'));
 const first=page.locator('#search-results a').first();
 await first.scrollIntoViewIfNeeded();
 const previousY=await page.evaluate(()=>scrollY);
 await clickResult(page, 'technology-reference', 'tech-rag');
 details.ragLanding = 'tech-rag';
 await page.goBack();
 details.returnedTo=await verifySearchReturn(page,key,id,previousY);
 console.log('Search return:',legacy,details.returnedTo);
 await findSearch(page, 'RAG', 'technology-reference', 'tech-rag');
 await page.locator('#search-clear').click();
 assert.equal(await input(page).inputValue(), '');
 assert(await page.locator('#search-results').isHidden());
 details.cleared = true;
 await findSearch(page, '手机没信号的时候记的东西会丢吗', 'mini-programs-and-mobile-apps', 'mobile-offline');
 await clickResult(page, 'mini-programs-and-mobile-apps', 'mobile-offline');
 details.secondLanding = 'mobile-offline';
}

async function historyNavigation(page, log) {
 const key = 'reading-companion';
 await page.goto(bookPath(key,'mature-methods'));
 await requireLocation(page, key, 'mature-methods');
 const startLength = await page.evaluate(() => history.length);
 await page.evaluate(() => { location.hash = 'linear-misreading'; });
 await requireLocation(page, key, 'book-ref-linear-misreading');
 assert.equal(await page.evaluate(() => history.length),startLength + 1);
 await page.goBack();
 await requireLocation(page, key, 'mature-methods');
 await page.goForward();
 await requireLocation(page, key, 'book-ref-linear-misreading');
 assert.equal(await page.evaluate(() => history.length),startLength + 1);
 assert.equal(log.documents,1);
 await findSearch(page,'RAG','technology-reference','tech-rag');
 await verifyRag(page);
 return {oneNewHistoryEntry:true, documentLoads:log.documents, results:ragTargets.length};
}

const volumeAnchors = ['web-three-layers', 'pd-execution', 'ops-recovery', 'mobile-offline',
                      'ai-retrieval', 'equipment-power-cycle', 'foundation-bits'];
const numerals = '一二三四五六七';

async function volume(page, key, order, details) {
 await page.goto(bookPath('catalog'));
 const href = bookPath(key);
 const volumeLinks = page.locator('#book-overview .book-volumes a');
 const catalogUrls = await volumeLinks.evaluateAll(nodes => nodes.map(node => node.href));
 const index = catalogUrls.indexOf(href);
 assert(index >= 0, 'Expected a catalog link for ' + key);
 const link = volumeLinks.nth(index);
 const catalogTitle = (await link.innerText()).trim();
 assert(catalogTitle.includes('卷' + numerals[order]));
 await link.click();
 await page.waitForURL(href);
 const eyebrow = page.locator('#top .eyebrow');
 const footer = page.locator('main footer');
 await eyebrow.waitFor({state:'visible'});
 assert(await footer.isVisible());
 Object.assign(details, {
  eyebrow: (await eyebrow.innerText()).trim(),
  bar: (await page.locator('.topbar .edition').innerText()).trim(),
  footer: (await footer.innerText()).trim(),
  catalogTitle,
 });
 const id = volumeAnchors[order];
 const [record] = search.filter(row => row.page === key && row.anchor === id);
 assert(record, 'Expected a search record for '+key+'#'+id);
 await findSearch(page, record.title, key, id);
 await clickResult(page, key, id);
 details.searchLanding = id;
 assert.equal(details.eyebrow, '卷' + numerals[order] + ' ' + mode + '阅读');
 assert.equal(details.bar, version + ' ' + mode + '阅读版');
 assert(details.footer.startsWith('本'+mode+'版基于《计算机技术通识》'+version));
}

async function main() {
 const channel = process.env.BOOK_TEST_CHANNEL || 'chrome';
 const browser = await chromium.launch({channel});
 const context = await browser.newContext({offline: !web, viewport: {width:1366,height:850}});
 const evidence = {edition, channel, browser:browser.version(), total, scopedAliases:[], checks:[], errors:[]};
 try {
  async function run(name, test, results = evidence.checks) {
   const details = {name};
   const page = await context.newPage();
   const log = monitor(page);
   try {
    Object.assign(details, await test(page, log, details));
    assert.deepEqual(log.scriptErrors,[]);
    assert.equal(log.forbiddenRequests,0);
    details.pass=true;
   } catch (error) {
    details.pass=false;
    details.error=error.message;
    evidence.errors.push(name);
    console.error('Failed:', name, error.stack || error.message);
    console.error('Reader state:', JSON.stringify({details, log}));
   } finally {
    results.push(details);
    await page.close();
   }
  }
  for (const alias of scopedAliases) await run(alias.legacy, async(page, log, details) => {
   Object.assign(details, await samePageAlias(page,alias,log));
   assert(details.canonical && details.exists && details.visible && details.focus && details.outline
          && details.allDetailsOpen && details.submitHandled, 'Alias did not position and initialize the reader');
   assert.equal(details.documentLoads,1);
   assert.equal(details.idleIndexLoads,0);
  }, evidence.scopedAliases);
  for (const name of ['intro-scene','linear-misreading',scopedAliases.at(-1).legacy]) {
   const {key, id} = scopedAliases.find(alias => alias.legacy === name);
   await run('search after ' + name, (page, log, details)=>searchAlias(page,key,name,id,log,details));
  }
  await run('canonical counterpart', async (page, log) => {
   await page.goto(bookPath('reading-companion','book-ref-intro-scene'));
   await requireLocation(page,'reading-companion','book-ref-intro-scene');
   assert.equal(log.indexes,0);
   await findSearch(page,'RAG','technology-reference','tech-rag');
   await verifyRag(page);
   return {results:ragTargets.length,indexLoads:log.indexes};
  });
  await run('cross-document event-1', async (page, log) => {
   await page.goto(bookPath('reading-companion','event-1')).catch(error => {
    if (!String(error.message).includes('net::ERR_ABORTED')) throw error;
   });
   await requireLocation(page,'catalog','event-1');
   assert.equal(log.documents,2);
   await findSearch(page,'RAG','technology-reference','tech-rag');
   await verifyRag(page);
   return {documentLoads:log.documents, results:ragTargets.length};
  });
  await run('open page hash change and back/forward',historyNavigation);
  const volumes = Object.keys(pages).filter(key => pages[key].volume);
  for (const [order,key] of volumes.entries()) {
   await run(key,(page,log,details)=>volume(page,key,order,details));
  }
 } finally {
  await browser.close();
  if (output) fs.writeFileSync(output,JSON.stringify(evidence,null,2)+'\n');
  console.log(edition, channel, evidence.scopedAliases.filter(check=>check.pass).length + '/33 aliases,',
              evidence.checks.filter(check=>check.pass).length + '/' + evidence.checks.length + ' browser checks');
  if (evidence.errors.length) process.exitCode=1;
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
