import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const html=readFileSync('index.html','utf8');
const core={};vm.runInNewContext(html.match(/<script id="ccarf-core">([\s\S]*?)<\/script>/)[1],core);
const C=core.CCARF_CORE;
const registry=json('data/exam-objectives.json');
const byId=new Map(registry.taskStatements.map(t=>[t.id,t]));
const files=['A','B','C'].map(p=>json('data/mock-'+p.toLowerCase()+'.json'));
const all=files.flatMap(f=>f.questions);
const expected={D1:16,D2:11,D3:12,D4:12,D5:9};
const normal=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
test('180 unique fixed mock questions; exact blueprint, valid answers, sources and review labels',()=>{
 assert.equal(all.length,180);assert.equal(new Set(all.map(q=>q.id)).size,180);assert.equal(new Set(all.map(q=>normal(q.question))).size,180);
 for(const f of files){
  assert.equal(f.questions.length,60);assert.equal(f.minutes,120);
  const domain={},scenario={};
  for(const q of f.questions){
   assert.equal(q.paper,f.paper);assert.match(q.question,/^[A-Za-z]/);assert.doesNotMatch(q.question,/[\u4e00-\u9fff]/);
   assert.equal(q.options.length,4);assert.equal(new Set(q.options.map(normal)).size,4);
   assert.ok(q.correctAnswers.every(i=>Number.isInteger(i)&&i>=0&&i<=3));
   assert.equal(new Set(q.correctAnswers).size,q.correctAnswers.length);
   assert.ok(q.type==='single'?q.correctAnswers.length===1:q.type==='multiple'&&q.correctAnswers.length>=2);
   assert.match(q.explanation,/[\u4e00-\u9fff]/);assert.equal(q.optionAnalysis.length,4);
   q.optionAnalysis.forEach((x,i)=>assert.equal(x.startsWith('正确：'),q.correctAnswers.includes(i)));
   const t=byId.get(q.taskStatementIds[0]);assert.ok(t);assert.equal(q.domain,t.domain);assert.equal(q.sourcePage,t.sourcePage);assert.equal(q.sourceDocument,t.sourceDocument);
   assert.equal(q.independentReviewed,false);assert.equal(q.humanReviewed,false);assert.equal(q.verified,false);
   domain[q.domain]=(domain[q.domain]||0)+1;scenario[q.scenarioId]=(scenario[q.scenarioId]||0)+1;
  }
  assert.deepEqual(domain,expected);assert.equal(Object.keys(scenario).length,4);assert.ok(Object.values(scenario).every(n=>n===15));
 }
});
test('fixed exam validation and grading use the actual page code',()=>{
 const fn=html.slice(html.indexOf('  function validateFixedPaper('),html.indexOf('  async function loadFixedPaper('));
 const check=vm.runInNewContext(fn+'\nvalidateFixedPaper');
 for(const f of files){
  const qs=check(f,f.paper);const correct=Object.fromEntries(qs.map(q=>[q.id,q.correctAnswers]));
  const wrong=Object.fromEntries(qs.map(q=>[q.id,[(q.correctAnswers[0]+1)%4]]));
  assert.equal(C.gradeExam(qs,correct).pct,100);assert.equal(C.gradeExam(qs,{}).unanswered,60);
  assert.ok(C.gradeExam(qs,wrong).pct<10);
  assert.equal(C.examRemainingMs(0,120,7200000),0);
  assert.throws(()=>check({...f,questions:f.questions.slice(1)},f.paper));
 }
 assert.equal(C.examBankFilter(all,{formal:true}).length,0);
 assert.match(html,/examState\.provisional \? \[\] : C\.buildExamEvidence/);
 assert.match(html,/完整 60 题复盘/);
});
test('manifest covers 39 real files and twelve timestamped note summaries',()=>{
 const map=json('data/curriculum-map.json');const notes=json('data/video-study-notes.json');
 assert.equal(map.resources.length,39);assert.equal(new Set(map.resources.map(x=>x.path)).size,39);
 for(const row of map.resources)assert.ok(existsSync(row.path),row.path);
 assert.equal(notes.notes.length,12);assert.equal(new Set(notes.notes.map(x=>x.id)).size,12);
 for(const n of notes.notes){assert.match(n.range,/\d\d:\d\d:\d\d/);assert.ok(n.text.length>100);assert.equal(n.kind,'condensed-study-notes');}
 const rows=notes.notes.map(n=>({id:n.id,docId:n.id,name:n.name,text:n.text,domains:[]}));
 const idx=C.buildIndex(rows);
 for(const [term,id] of [['stop_reason','video-note-01'],['MCP Resources','video-note-12'],['权限 沙箱','video-note-09'],['JSON Schema','video-note-10'],['case_facts','video-note-11']]){
  assert.ok(C.search(idx,term,{limit:4}).some(hit=>hit.id===id),term);
 }
 assert.match(html,/await ensureBundledKB\(\)/);
});
test('API transport: success, empty response, 401/402/429, offline and timeout; no real key',async()=>{
 const src=html.slice(html.indexOf('  function errText(res)'),html.indexOf('  /* ---------------- 上下文与系统提示 ---------------- */'));
 const fake='mock-only-not-a-real-key';
 function harness(fetch){
  let persisted=0;
  const env={fetch,apiKey:()=>fake,cfg:{provider:'deepseek',model:'deepseek-flash',baseUrl:'https://example.invalid/v1'},DEFAULT_MODEL:{},AbortController,setTimeout,clearTimeout,window:{},TypeError,authHeaders:(_,k)=>({authorization:'Bearer '+k}),persist:()=>persisted++,updateCoachState:()=>{}};
  const call=vm.runInNewContext(src+'\ncallModel',env);return {call,env};
 }
 let h=harness(async(url,req)=>{assert.equal(url,'https://example.invalid/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer '+fake);assert.equal(JSON.parse(req.body).messages[0].role,'system');assert.equal(JSON.parse(req.body).model,'deepseek-flash');assert.deepEqual(JSON.parse(req.body).thinking,{type:'disabled'});return {ok:true,json:async()=>({choices:[{message:{content:'可用'}}]})}});
 assert.equal(await h.call([{role:'user',content:'test'}],'system'),'可用');assert.equal(h.env.cfg.verified,true);
 for(const status of [401,402,429]){
  h=harness(async()=>({ok:false,status}));
  await assert.rejects(h.call([],'test'),new RegExp('HTTP '+status));assert.equal(h.env.cfg.verified,false);
 }
 h=harness(async()=>({ok:true,json:async()=>({choices:[{message:{content:null}}]})}));await assert.rejects(h.call([],'test'),/未返回有效文本/);
 h=harness(async()=>{throw new TypeError('offline')});await assert.rejects(h.call([],'test'),/网络不可达/);
 h=harness(async()=>{const e=new Error('timeout');e.name='AbortError';throw e});await assert.rejects(h.call([],'test'),/请求超时/);
 h=harness(async()=>{throw new Error(fake)});await assert.rejects(h.call([],'test'),/已隐藏/);assert.ok(!h.env.cfg.lastError.includes(fake));
});

test('current DeepSeek model defaults and legacy migration preserve custom model IDs',()=>{
 const src=html.slice(html.indexOf('  function normalizeDeepSeekModel('),html.indexOf('  var migratedModel'));
 const normalize=vm.runInNewContext(src+'\nnormalizeDeepSeekModel');
 for(const legacy of ['deepseek-chat','deepseek-reasoner','deepseek-v4-flash','deepseek-v4-flash-vision-exp'])assert.equal(normalize('deepseek',legacy),'deepseek-flash');
 assert.equal(normalize('deepseek','deepseek-v4-pro'),'deepseek-v4-pro');assert.equal(normalize('openai','deepseek-chat'),'deepseek-chat');assert.match(html,/deepseek: \{ base: "https:\/\/api\.deepseek\.com", model: "deepseek-flash" \}/);
});
