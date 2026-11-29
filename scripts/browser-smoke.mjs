// Real headless browser smoke against the exact static site. API calls use a local fake server.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const playwright=process.env.CCARF_PLAYWRIGHT_DIR?require(resolve(process.env.CCARF_PLAYWRIGHT_DIR,'node_modules/playwright')):require('playwright');
const root=process.cwd(), prefix='/ccarf-study-guide/', fake='browser-smoke-not-a-real-api-key';
const calls=[];
const mime={'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css','.js':'application/javascript','.pdf':'application/pdf','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  if(url.pathname===prefix+'mock/v1/chat/completions'&&req.method==='POST'){
   let body='';for await(const chunk of req)body+=chunk;
   assert.equal(req.headers.authorization,'Bearer '+fake);
   const data=JSON.parse(body);calls.push(data);
   const content=data.messages[0]?.content.includes('连通性测试')?'可用':'工具调用应回传匹配的工具结果 [1]。';
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({choices:[{message:{content}}],usage:{prompt_tokens:50,completion_tokens:12}}));return;
  }
  if(req.method!=='GET'||!url.pathname.startsWith(prefix)){res.writeHead(404);res.end();return;}
  const name=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html', file=resolve(root,name);
  if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream','cache-control':'no-store'});
  createReadStream(file).pipe(res);
 }catch(e){res.writeHead(500);res.end('mock or static server error');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port+prefix;
let browser;
try{
 const sys=['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(n=>spawnSync('which',[n],{encoding:'utf8'})).find(x=>x.status===0);
 browser=await playwright.chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],...(sys?{executablePath:sys.stdout.trim()}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 page.setDefaultTimeout(20000);
 async function indexed(){
  await page.waitForFunction(()=>window.CCARF_BUNDLE_STATUS&&window.CCARF_BUNDLE_STATUS.resources===39&&window.CCARF_BUNDLE_STATUS.videos===12,{timeout:40000});
  const state=await page.evaluate(()=>window.CCARF_BUNDLE_STATUS);
  assert.equal(state.failures.length,0);assert.ok(state.chunks>500);assert.equal(state.emptyPages.reduce((n,x)=>n+x.pages.length,0),3);
  return state;
 }
 await page.goto(base,{waitUntil:'domcontentloaded'});const state=await indexed();
 console.log('browser: indexed '+state.resources+' originals + '+state.videos+' notes; '+state.chunks+' chunks');
 const hits=await page.evaluate(()=>window.CCARF_retrieve('stop_reason tool_use end_turn'));
 assert.ok(hits.length&&hits.length<=4);assert.ok(hits.some(x=>Number.isInteger(x.page)));
 assert.equal(await page.locator('#gdStart').innerText(),'开始第一课 →');
 assert.ok(await page.locator('#gdWelcome').isVisible());
 assert.equal(await page.locator('#academy14').isVisible(),false);
 assert.equal(await page.locator('#academy-video').isVisible(),false);
 assert.equal(await page.locator('#studio').isVisible(),false);
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await page.locator('#gdStart').click();
 assert.match(await page.locator('#gdStepTitle').innerText(),/AI 老师讲解/);
 assert.ok(await page.locator('#gdCoachSlot').isVisible());
 assert.ok(await page.locator('#gdNext').isEnabled());
 await page.locator('#openSettings').click();
 await page.locator('#provider').selectOption('deepseek');
 await page.locator('#apiKey').fill(fake);
 await page.locator('#model').fill('mock-model');
 await page.locator('#baseUrl').fill(base+'mock/v1');
 await page.locator('#rememberKey').check();
 await page.locator('#testBtn').click();
 await page.waitForFunction(()=>document.getElementById('setStatus')?.textContent.includes('连接正常'));
 await page.evaluate(()=>document.getElementById('settings').close());
 await page.reload({waitUntil:'domcontentloaded'});await indexed();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('ccarf.key'))),fake);
 assert.equal(await page.evaluate(()=>window.CCARF_AI.config().provider),'deepseek');
 assert.match(await page.locator('#gdStepTitle').innerText(),/AI 老师讲解/);
 await page.locator('#gdAsk').click();
 await page.waitForFunction(()=>document.getElementById('chatLog')?.textContent.includes('本次检索候选资料'));
 await page.waitForFunction(()=>!window.CCARF_guidedBusy());
 assert.ok(calls.length>=2);
 await page.locator('#chatInput').fill('stop_reason tool_use 如何处理？');
 await page.locator('#chatSend').click();
 await page.waitForFunction(()=>!window.CCARF_guidedBusy()&&document.getElementById('chatLog')?.textContent.includes('本次检索候选资料'));
 assert.ok(calls.length>=3);
 assert.ok(calls.at(-1).messages[0].content.includes('[1]'));
 assert.ok(calls.at(-1).messages[0].content.includes('PDF 第'));
 console.log('browser: saved mock connection survives reload; contextual tutor and source citations passed');
 await page.locator('#gdNext').click();
 assert.match(await page.locator('#gdStepTitle').innerText(),/图解核心原理/);
 assert.equal(await page.locator('#gdCoachSlot').isVisible(),false);
 await page.reload({waitUntil:'domcontentloaded'});await indexed();
 assert.match(await page.locator('#gdStepTitle').innerText(),/图解核心原理/);
 await page.locator('#gdNext').click();
 assert.equal(await page.locator('#gdContent a[href*="youtube.com"]').count(),4);
 await page.locator('#gdNext').click();
 assert.ok((await page.locator('#gdContent a').first().getAttribute('href')).endsWith('#page=5'));
 await page.locator('#gdNext').click();
 assert.equal(await page.locator('#gdNext').isEnabled(),false);
 await page.locator('#gdLabCheck').check();
 await page.locator('#gdNext').click();
 assert.match(await page.locator('#gdStepTitle').innerText(),/测试与复盘/);
 await page.locator('[data-gd-q="0"][data-gd-option="1"]').click();
 assert.equal(await page.locator('#gdNext').isEnabled(),false);
 await page.locator('[data-gd-q="0"][data-gd-option="0"]').click();
 await page.locator('[data-gd-q="1"][data-gd-option="1"]').click();
 assert.equal(await page.locator('#gdNext').isEnabled(),true);
 await page.waitForFunction(()=>!window.CCARF_guidedBusy());
 await page.locator('#gdNext').click();
 assert.match(await page.locator('#gdTitle').innerText(),/第 2 课/);
 assert.match(await page.locator('#gdProgress').innerText(),/已完成 1 \/ 14/);
 assert.ok(await page.locator('#gdStart').isVisible());
 console.log('browser: guided first lesson, diagram, video, reading, practice gate, quiz correction, persisted step and next day passed');
 async function openPaper(day,paper){
  await page.goto(base+'#top',{waitUntil:'domcontentloaded'});
  await page.locator('.gd-secondary summary').click().catch(()=>{});
  if(!await page.locator('#gdDaySelect').isVisible())await page.locator('.gd-secondary summary').click();
  await page.locator('#gdDaySelect').selectOption(String(day));
  if(await page.locator('#gdStart').isVisible())await page.locator('#gdStart').click();
  await page.locator('#gdExam').click();
  await page.locator('#examView').waitFor({state:'visible'});
  assert.equal(await page.locator('#examPaper').inputValue(),paper);
  const ex=await page.evaluate(()=>JSON.parse(localStorage.getItem('ccarf.exam')));
  assert.equal(ex.paper,paper);assert.equal(ex.questions.length,60);assert.equal(ex.minutes,120);assert.equal(ex.provisional,true);
  return ex;
 }
 const a=await openPaper(12,'A');
 await page.locator('#examQuestion [data-i="'+a.questions[0].correctAnswers[0]+'"]').click();
 if(a.questions[0].type==='multiple')for(const i of a.questions[0].correctAnswers.slice(1))await page.locator('#examQuestion [data-i="'+i+'"]').click();
 await page.locator('#examMark').click();await page.locator('#examNext').click();
 await page.reload({waitUntil:'domcontentloaded'});await indexed();
 // Restore the exam tab via the day's link after reload.
 await page.locator('#examView').waitFor({state:'visible'});
 const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('ccarf.exam')));
 assert.equal(restored.index,1);assert.ok(restored.marked[a.questions[0].id]);assert.deepEqual(restored.answers[a.questions[0].id].sort(),a.questions[0].correctAnswers.slice().sort());
 await page.locator('#examSubmit').click();await page.locator('#examReport').waitFor({state:'visible'});
 assert.match(await page.locator('#examReport').innerText(),/1 \/ 60/);
 assert.match(await page.locator('#examReport').innerText(),/完整 60 题复盘/);
 await page.locator('#examReport a[href="#top"]').click();
 await page.locator('#gdLesson').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('gdNext').disabled);
 assert.equal(await page.locator('#gdNext').isEnabled(),true);
 await page.locator('#gdNext').click();
 assert.match(await page.locator('#gdStepTitle').innerText(),/考试复盘/);
 assert.equal(await page.locator('#gdNext').isEnabled(),false);
 await page.locator('#gdLabCheck').check();
 await page.locator('#gdNext').click();
 assert.match(await page.locator('#gdTitle').innerText(),/Day 13/);
 const b=await openPaper(13,'B');
 const wrong=[0,1,2,3].find(i=>!b.questions[0].correctAnswers.includes(i));
 await page.locator('#examQuestion [data-i="'+wrong+'"]').click();await page.locator('#examSubmit').click();
 await page.locator('#examReport').waitFor({state:'visible'});
 assert.ok(await page.evaluate(q=>JSON.parse(localStorage.getItem('ccarf.cards')||'[]').some(c=>c.question===q),b.questions[0].question));
 await page.setViewportSize({width:390,height:844});
 const c=await openPaper(14,'C');
 assert.equal(c.questions.length,60);assert.ok(await page.locator('#examQuestion .opt').first().isVisible());
 await page.locator('#examSubmit').click();await page.locator('#examReport').waitFor({state:'visible'});
 const hist=await page.evaluate(()=>JSON.parse(localStorage.getItem('ccarf.exams')||'[]'));
 assert.equal(hist.length,3);assert.ok(hist.every(h=>h.evidenceApplied===0));
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('browser: desktop and mobile viewports, A/B/C exam start, persistence, marking, scoring, wrong-answer cards and provisional evidence all passed');
 console.log('browser-smoke: PASS (real Chromium, mocked DeepSeek only)');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
