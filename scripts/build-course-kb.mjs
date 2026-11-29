// Build a public, page-preserving corpus from the checked-in course manifest.
// Requires Poppler pdftotext at build time only; no browser runtime dependency.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
const root=process.cwd();
const manifest=JSON.parse(readFileSync('data/curriculum-map.json','utf8'));
const resources=manifest.resources;
if(resources.length!==39 || new Set(resources.map(x=>x.path)).size!==39)throw new Error('Manifest must contain 39 unique documents');
const rows=[], errors=[];
for(const row of resources){
  try {
    const path=resolve(root,row.path);
    if(!path.startsWith(root+sep)||!existsSync(path))throw new Error('missing or unsafe path');
    let pages;
    if(/\.pdf$/i.test(row.path)){
      const p=spawnSync('pdftotext',['-enc','UTF-8','-layout',path,'-'],{encoding:'utf8',maxBuffer:64*1024*1024});
      if(p.error||p.status!==0)throw new Error(p.error?.message||'pdftotext exited '+p.status);
      const pageTexts=p.stdout.split('\f');if(pageTexts[pageTexts.length-1]==='')pageTexts.pop();
      pages=pageTexts.map((text,i)=>({page:i+1,text:text.trim()}));
    }else pages=[{page:null,text:readFileSync(path,'utf8').trim()}];
    const chars=pages.reduce((n,p)=>n+p.text.length,0),emptyPages=pages.filter(p=>!p.text).map(p=>p.page);
    if(!chars)throw new Error('no text extracted');
    const payload=gzipSync(JSON.stringify(pages),{level:9}).toString('base64');
    const entry={path:row.path,name:row.name,domains:row.domains||[],pageCount:pages.length,emptyPages,chars,encoding:'gzip+base64',payload};
    rows.push(entry);
    if(process.argv.includes('--emit')) console.log('CCARF_KB_ROW:'+JSON.stringify(entry));
  }catch(e){errors.push({path:row.path,error:e.message});}
}
const result={schema:1,expected:resources.length,documents:rows,errors,method:'Poppler pdftotext -layout; PDF page indices retained; text files UTF-8'};
console.log('CCARF_KB_SUMMARY:'+JSON.stringify({expected:result.expected,actual:rows.length,chars:rows.reduce((n,r)=>n+r.chars,0),emptyPages:rows.reduce((n,r)=>n+r.emptyPages.length,0),errors}));
if(process.argv.includes('--write'))writeFileSync('data/course-kb.json',JSON.stringify(result));
if(errors.length)process.exitCode=1;
