import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('index.html','utf8');
const guide=JSON.parse(readFileSync('data/exam-objectives.json','utf8'));
const start=html.indexOf('/* Domain 1 interactive labs —');
const end=html.indexOf('var labels=["AI 老师讲解"',start);
assert.ok(start>=0&&end>start,'interactive lab block present');
const sandbox={};
vm.runInNewContext(html.slice(start,end),sandbox);
const {domain1Labs:labs,d1Run,d1Complete,d1ForDay,d1Records}=sandbox;
test('all seven official D1 task statements have a matching lab and PDF page',()=>{
  const expected=guide.taskStatements.filter(t=>t.domain==='D1');
  assert.equal(labs.length,expected.length);
  assert.equal(new Set(labs.map(l=>l.id)).size,expected.length);
  for(const t of expected){
    const lab=labs.find(l=>l.id===t.id);
    assert.ok(lab,t.id);
    assert.equal(lab.page,t.sourcePage);
    assert.equal(lab.cases.length,2);
    assert.ok(lab.feynman.length>0);
  }
});
test('each branch produces a trace, exactly one satisfies the constraints, incorrect choices cannot complete a lab',()=>{
  for(const lab of labs){
    const records={};
    assert.equal(d1Complete(lab,records),false);
    for(const [i,c] of lab.cases.entries()){
      let correct=-1,passed=0;
      for(const [j,o] of c.options.entries()){
        const r=d1Run(lab,i,j);
        assert.ok(r.trace.length>=2);
        assert.equal(r.ok,o[2]);
        assert.ok(r.why.length>0);
        if(r.ok){correct=j;passed++;}
        else {const bad={...records,[lab.id+'-'+i]:j};assert.equal(d1Complete(lab,bad),false);}
      }
      assert.equal(passed,1);
      assert.equal(d1Run(lab,i,99),null);
      records[lab.id+'-'+i]=correct;
    }
    assert.equal(d1Complete(lab,records),true);
  }
});
test('guided lesson days retain original mapping and storage is additive',()=>{
  assert.equal(d1ForDay(1).length,1);
  assert.equal(d1ForDay(5).length,3);
  assert.equal(d1ForDay(8).length,0);
  const d={step:4,lab:true,answers:{0:1},done:true};
  d1Records(d)['D1.1-0']=1;
  assert.equal(d.step,4);assert.equal(d.lab,true);assert.equal(d.done,true);assert.equal(d.answers[0],1);
  assert.equal(d.d1['D1.1-0'],1);
  assert.ok(html.includes('d1Bind(d);'));
  assert.ok(html.includes('content=d1Markup(d)+'));
});
