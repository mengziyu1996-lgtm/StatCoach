import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { service } from '../src/service.js';
import { store } from '../src/store.js';
import { parseAnswer,promptFor } from '../src/prompts.js';

function session(t,opts={}){
  const dir=mkdtempSync(join(tmpdir(),'statcoach-refs-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const db=store(dir),app=service({db,now:()=> '2026-12-19',...opts});
  const keys=rows=>writeFileSync(join(dir,'official-keys.json'),JSON.stringify(rows));
  return {app,db,keys};
}
test('public catalog has no keys and every item has an allowed URL and unique number',async t=>{
  const {app}=session(t);
  const {catalog}=await app('materials');
  assert.equal(new Set(catalog.map(e=>e.id)).size,catalog.length);
  const hosts=readFileSync(new URL('../desktop/Program.cs',import.meta.url),'utf8').split('string[] StudySites=')[1].split('};')[0];
  for(const e of catalog){
    assert.equal(new Set(e.items.map(i=>i.no)).size,e.items.length);
    for(const u of [e.url,e.answerUrl,e.sourceUrl,...e.items.flatMap(i=>[i.url,i.answerUrl])].filter(Boolean)){
      const url=new URL(u);
      assert.ok(url.protocol==='https:'&&hosts.includes('"'+url.hostname+'"'),u);
    }
    for(const i of e.items)assert.ok(!i.auto&&!('key' in i)&&!('expected' in i));
  }
  assert.equal(catalog.find(e=>e.stage==='ml'&&e.kind==='sample').items[5].options,6);
  assert.ok(catalog.find(e=>e.id==='base-book-text').items[25].answerUrl.endsWith('#page=13'));
  assert.equal(catalog.find(e=>e.id==='career-reference-v4-solutions').items.length,50);
  assert.equal(catalog.find(e=>e.id==='base-bellcurve').items.length,30);
});
test('private choice and decimal keys, self assessment, unique daily IDs and no original progress pollution',async t=>{
  const {app,keys,db}=session(t);
  await app('settings',{goal:2});
  const id='research-past-202106';
  const fake=Array(35).fill('');
  fake[0]='-1.25';fake[5]='5';
  keys({[id]:fake});
  const load=async()=> (await app('materials')).catalog.find(e=>e.id===id).items;
  assert.ok((await load())[0].auto);
  assert.ok(!JSON.stringify(await load()).includes('-1.25'));
  const grade=(index,data)=>app('materialGrade',{id,index,...data});
  await assert.rejects(grade(0,{answer:'-125e-2'}));
  await assert.rejects(grade(0,{self:true}));
  await assert.rejects(grade(2,{answer:'5'}));
  await assert.rejects(grade(5,{answer:'6'}));
  await assert.rejects(grade(-1,{answer:'1'}));
  await assert.rejects(grade(35,{answer:'1'}));
  await assert.rejects(app('materialGrade',{id:'bad',index:0,self:true}));
  assert.ok(!(await grade(0,{answer:'0'})).correct);
  const first=await grade(0,{answer:'－１．２５００'});
  assert.deepEqual(first,{correct:true,expected:'-1.25'});
  assert.equal((await app('boot')).daily.count,1);
  assert.equal((await load())[0].last.count,2);
  assert.equal((await load())[0].last.correct,true);
  assert.ok((await grade(5,{answer:'５'})).correct);
  assert.deepEqual((await app('boot')).daily,{checked:true,count:2,hits:2,attempts:3});
  assert.ok(!(await grade(2,{self:false})).correct);
  assert.ok((await load())[2].last.self);
  assert.deepEqual(db.read().cards,{});
  assert.ok(!JSON.stringify(db.read()).includes('-1.25'));
  keys({[id]:['5']});
  assert.ok(!(await load())[0].auto);
});
test('checking is opt-in, saves report outside network I/O, and defers next weekly check',async t=>{
  let count=0;
  const {app,db}=session(t,{check:async ({previous})=>{
    assert.equal(previous?.rows.length,count===0?undefined:0);
    count++;db.change(s=>{s.prefs.goal=14;});
    return {checkedAt:new Date().toISOString(),rows:[]};
  }});
  assert.equal((await app('boot')).weeklyDue,false);
  await app('weekly',{enabled:true});
  assert.equal((await app('boot')).weeklyDue,true);
  assert.equal(count,0);
  await app('sourceCheck');
  assert.equal((await app('boot')).weeklyDue,false);
  assert.equal((await app('boot')).prefs.goal,14);
  db.change(s=>{s.report.checkedAt='2020-02-01T00:00:00Z';});
  assert.equal((await app('boot')).weeklyDue,true);
  await app('sourceCheck');
  assert.equal(count,2);
  await app('weekly',{enabled:false});
  assert.ok(!(await app('materials')).weekly);
});
test('blind review excludes answer and history, reports ambiguity or a conflict and preserves score',async t=>{
  let answer=-1;
  const {app}=session(t,{coach:{ask:async req=>{
    assert.equal(req.mode,'verify');
    assert.deepEqual(Object.keys(req.question).sort(),['choices','ja','zh']);
    assert.ok(!req.messages&&!req.text);
    assert.ok(!promptFor(req).includes('student'));
    return {provider:'ollama',model:'demo',...parseAnswer(JSON.stringify({answer,reply:'mock'}),req)};
  }}});
  const {session:{token}}=await app('boot');
  await assert.rejects(app('verify',{token}));
  const after=await app('grade',{token,pick:2});
  assert.match((await app('verify',{token})).chat.at(-1).reply,/无法确定/);
  answer=(after.question.answer+1)%4;
  const check=await app('verify',{token});
  assert.match(check.chat.at(-1).reply,/有分歧/);
  assert.deepEqual(after.daily,check.daily);
  assert.equal(after.question.answer,check.question.answer);
  assert.throws(()=>parseAnswer('{"answer":5,"reply":"invalid"}',{mode:'verify'}));
});
