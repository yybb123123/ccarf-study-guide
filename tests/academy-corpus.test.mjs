import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import vm from 'node:vm';
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const html=readFileSync('index.html','utf8');
const ctx={};vm.runInNewContext(html.match(/<script id="ccarf-core">([\s\S]*?)<\/script>/)[1],ctx);
const C=ctx.CCARF_CORE;
const bundle=json('data/course-kb.json'),map=json('data/curriculum-map.json'),notes=json('data/video-study-notes.json');
const indexRows=[];
test('actual extracted corpus: 39 originals, 594 PDF page indices, 945173 characters; no failed documents',()=>{
 assert.equal(bundle.documents.length,39);assert.equal(bundle.errors.length,0);
 assert.deepEqual(bundle.documents.map(d=>d.path).sort(),map.resources.map(r=>r.path).sort());
 let pdfPages=0,chars=0,empty=0,pdfs=0;
 for(const d of bundle.documents){
  const pages=JSON.parse(gunzipSync(Buffer.from(d.payload,'base64')).toString('utf8'));
  const pdf=/\.pdf$/i.test(d.path);
  if(pdf){pdfs++;pdfPages+=pages.length;}
  assert.equal(pages.length,d.pageCount);
  assert.deepEqual(pages.filter(p=>!p.text).map(p=>p.page),d.emptyPages);
  empty+=d.emptyPages.length;
  const n=pages.reduce((sum,p)=>sum+p.text.length,0);assert.equal(n,d.chars);chars+=n;
  for(let i=0;i<pages.length;i++){
   const p=pages[i];assert.equal(p.page,pdf?i+1:null);
   C.chunkText(p.text,1200,150).forEach((c,k)=>indexRows.push({id:d.path+':'+i+':'+k,docId:d.path,name:d.name,page:p.page,text:c.text,domains:d.domains}));
  }
 }
 assert.equal(pdfs,31);assert.equal(pdfPages,594);assert.equal(chars,945173);assert.equal(empty,3);
 for(const n of notes.notes)indexRows.push({id:n.id,docId:n.id,name:n.name,text:n.text,domains:[]});
 assert.ok(indexRows.length>500);
});
test('actual full corpus BM25 retrieval covers five exam domains and retains page-linked chunks',()=>{
 const idx=C.buildIndex(indexRows);
 const lookup=new Map(indexRows.map(x=>[x.id,x]));
 const probes=[
  ['stop_reason tool_use end_turn',/Exam_Guide|Tool_Use|Building_Effective|视频学习笔记/],
  ['MCP server resources tool descriptions',/MCP|Exam_Guide|视频学习笔记/],
  ['CLAUDE.md path scoped rules',/Memory|Skills|Subagents|Exam_Guide|视频学习笔记/],
  ['structured outputs JSON schema',/Structured_Outputs|Exam_Guide|视频学习笔记/],
  ['contextual retrieval BM25',/Contextual_Retrieval|Exam_Guide|视频学习笔记/]
 ];
 for(const [q,pattern] of probes){
  const hits=C.search(idx,q,{limit:4});assert.ok(hits.length,q);
  assert.ok(hits.some(x=>pattern.test(x.name)),q+': '+hits.map(x=>x.name).join(','));
  for(const h of hits){const row=lookup.get(h.id);assert.ok(row?.text.length);if(/\.pdf$/i.test(row.docId))assert.ok(Number.isInteger(row.page)&&row.page>0);}
 }
});
test('cross-paper lexical duplicate audit (not an independent semantic review)',()=>{
 const rows=['a','b','c'].flatMap(p=>json('data/mock-'+p+'.json').questions);
 const stop=new Set('a an the of to in on and or is are was were be been being for from by with as at it its their this that which what how should can could would do does not only all each one'.split(' '));
 const sets=rows.map(q=>new Set(q.question.toLowerCase().match(/[a-z0-9]+/g).filter(x=>!stop.has(x))));
 for(let i=0;i<sets.length;i++)for(let j=i+1;j<sets.length;j++){
  const intersection=[...sets[i]].filter(x=>sets[j].has(x)).length;
  assert.ok(intersection/(sets[i].size+sets[j].size-intersection)<0.35,rows[i].id+' resembles '+rows[j].id);
 }
});
