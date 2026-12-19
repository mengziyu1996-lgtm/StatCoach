import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {must,recordAttempt} from './practice.js';

const entries=JSON.parse(readFileSync(new URL('./materials.json',import.meta.url),'utf8'));
const cardId=(entry,item)=>'ref:'+entry.id+':'+item.no;
const page=(url,n)=>url && n ? url+'#page='+n : url;
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
function keys(dir){
  try {
    const data=JSON.parse(readFileSync(join(dir,'official-keys.json'),'utf8').replace(/^\uFEFF/,''));
    return data && typeof data==='object'?data:{};
  } catch {return {};}
}
function expected(data,entry,index){
  const list=data[entry.id],item=entry.items[index];
  if(!Array.isArray(list)||list.length!==entry.items.length)return null;
  const value=String(list[index]??'').trim();
  if(item.keyType==='number')return decimal.test(value)&&value.length<=28?value:null;
  return item.options && /^[1-9]$/.test(value) && Number(value)<=item.options ? value:null;
}
export function materials(s,dir){
  const privateData=keys(dir);
  const catalog=entries.map(entry=>({...entry,items:entry.items.map((item,index)=>({
    ...item,url:page(item.url||entry.url,item.page),
    answerUrl:page(item.answerUrl||entry.answerUrl,item.answerPage),
    auto:expected(privateData,entry,index)!==null,
    last:s.references?.[cardId(entry,item)]
  }))}));
  return {catalog,weekly:!!s.weekly,report:s.report};
}
function normalize(value){
  // Compare decimal strings exactly without floating-point rounding.
  const [whole,part='']=value.replace(/^[+-]/,'').split('.');
  const n=(whole.replace(/^0+/,'')||'0')+'.'+part.replace(/0+$/,'');
  return value.startsWith('-')&&n!=='0.'?'-'+n:n;
}
export function gradeMaterial(s,dir,{id,index,answer,self},today){
  const entry=entries.find(x=>x.id===id);
  must(entry&&Number.isInteger(index)&&index>=0&&index<entry.items.length,'请选择资料和题号。');
  const item=entry.items[index],key=expected(keys(dir),entry,index);
  let correct;
  if(key===null){
    must(typeof self==='boolean' && answer===undefined,'请先查阅原解答，再选择自评结果。');
    correct=self;
  }else{
    must(typeof answer==='string' && self===undefined,'请填写答案。');
    const raw=answer.trim().normalize('NFKC');
    if(item.keyType==='number'){
      must(raw.length<=28&&decimal.test(raw),'请按原题要求输入十进制数值。');
      correct=normalize(raw)===normalize(key);
    }else{
      must(/^[1-9]$/.test(raw)&&Number(raw)<=item.options,'请输入 1 至 '+item.options+' 的选项编号。');
      correct=raw===key;
    }
  }
  const card=cardId(entry,item);
  s.references??={};
  const old=s.references[card];
  s.references[card]={correct,day:today,count:(old?.count||0)+1,self:key===null};
  recordAttempt(s,card,correct,today);
  return {correct,expected:key??undefined};
}
