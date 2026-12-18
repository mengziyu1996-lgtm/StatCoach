import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCoach, CoachError, checkedModels} from '../src/router.js';
import {parseAnswer} from '../src/prompts.js';
import {extract,command} from '../src/providers.js';
const ok=JSON.stringify({reply:'先排序。'});
const payload={mode:'tutor',exam:'統計検定 2級',question:{ja:'中央値は？'},text:'怎么做',messages:[]};
const probe=async()=>({
  codex:{status:'ok',windows:[{remaining:.9}]},
  claude:{status:'ok',windows:[{remaining:0}]},
  gemini:{status:'ok',windows:[{remaining:.2}]}
});
const tools={codex:'a',claude:'b',agy:'c'};
const models={gemini:'gemini-test',codex:'test-codex',claude:'sonnet',ollama:''};
test('auto uses preferred model per provider and skips exhausted pools',async()=>{
  const calls=[];
  const coach=createCoach({tools,models,probe,run:async({id,model})=>{
    calls.push([id,model]);
    if(id==='codex') throw new CoachError('quota','限额');
    return ok;
  }});
  const res=await coach.ask({...payload,route:'auto',models:{gemini:'gemini-custom'}});
  assert.equal(res.reply,'先排序。');
  assert.equal(res.skipped[0].id,'codex');
  assert.deepEqual(calls,[['codex','test-codex'],['gemini','gemini-custom']]);
});
test('pinned provider never calls another model even on a format error',async()=>{
  const calls=[];
  const coach=createCoach({tools,models,probe,run:async({id})=>{calls.push(id);return '{}';}});
  await assert.rejects(coach.ask({...payload,route:'codex'}));
  assert.deepEqual(calls,['codex']);
});
test('local chat and errors never probe or invoke a cloud service',async()=>{
  let called=false;
  const spy=()=>{called=true;throw new Error();};
  const local={ask:async({model})=>{if(!model)throw new Error('local');return {model,raw:ok}}};
  const coach=createCoach({tools,models,local,probe:spy,run:spy});
  const res=await coach.ask({...payload,route:'ollama',models:{ollama:'a:1'}});
  assert.equal(res.model,'a:1');
  await assert.rejects(coach.ask({...payload,route:'ollama'}),/local/);
  assert.equal(called,false);
});
test('reject malformed model IDs, repeated items and malformed choices',()=>{
  for(const val of [{codex:'--abc'},{claude:'bad text'},{ollama:'m:cloud'},{gemini:'sk-secret'}])
    assert.throws(()=>checkedModels(val));
  const q={ja:'標本は？',zh:'样本？',choices:['1','2','3','4'],answer:2,why:'推导',hint:'线索'};
  const parse=(data,avoid=[])=>parseAnswer(JSON.stringify(data),{mode:'generate',avoid});
  assert.deepEqual(parse(q),q);
  for (const bad of [{choices:['1','2','3',' 2']},{answer:4},{hint:''}])
    assert.throws(()=>parse({...q,...bad}));
  assert.throws(()=>parse(q,[q.ja]));
});
test('CLI envelopes parse and prompt stays on stdin',()=>{
  for(const [id,model,out] of [
    ['codex','gpt-test',ok],['claude','sonnet',JSON.stringify({result:ok})],
    ['gemini','gemini-a',JSON.stringify({event:'result',result:{status:'SUCCESS',response:ok}})],
    ['legacy','gemini-a',JSON.stringify({response:ok})]
  ]){
    const {args,input}=command(id,model,'test input');
    assert.ok(input.includes('test input')&&!args.join().includes('test input'));
    assert.equal(extract(id,out,'',0),ok);
  }
});
