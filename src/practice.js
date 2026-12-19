import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CoachError, ids, checkedModels } from './router.js';

export const tracks={
  base:{name:'統計検定 2級',label:'共同基础'},
  research:{name:'統計検定 準1級',label:'科研与论文'},
  career:{name:'DS検定 ★',label:'数据科学就业'},
  ml:{name:'統計検定 DS発展',label:'AI 与机器学习'},
};
export const exams=Object.keys(tracks);
export const bank=exams.flatMap(stage=>JSON.parse(readFileSync(new URL('./bank/'+stage+'.json',import.meta.url),'utf8')).map(q=>({...q,stage})));
export const all=state=>bank.concat(state.generated);
export function must(ok,msg='参数有误。'){ if(!ok)throw new CoachError('invalid',msg); }
const pad=v=>String(v).padStart(2,'0');
export const localDay=(date=new Date())=>[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-');
export function shift(day,n) {
  const d=new Date(day+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function dayStats(state,day) {
  const row=state.days[day];
  return {count:row?.ids.length||0, hits:row?.hits||0, attempts:row?.attempts||0, checked:!!row?.checked};
}
function checkGoal(s,today){
  if(dayStats(s,today).count>=s.prefs.goal)s.days[today].checked=true;
}
export function manual(s,today){
  must(dayStats(s,today).count>0,'先完成一道练习，再来打卡。');
  s.days[today].checked=true;
}
export function preferences(s,d,today){
  const p=s.prefs;
  if(d.goal!==undefined){
    must(Number.isInteger(d.goal)&&d.goal>=1&&d.goal<=500,'每日目标应为 1 到 500 的整数。');
    p.goal=d.goal;
    checkGoal(s,today);
  }
  if(d.lang!==undefined){must(['zh','ja','both'].includes(d.lang)); p.lang=d.lang;}
  if(d.track!==undefined){must(exams.slice(1).includes(d.track)); p.track=d.track; if(p.stage!=='base')p.stage=p.track;}
  if(d.stage!==undefined){must(exams.includes(d.stage)); p.stage=d.stage; if(p.stage!=='base')p.track=p.stage;}
  if(d.route!==undefined){must(['auto',...ids].includes(d.route),'模型入口无效。');p.route=d.route;}
  if(d.models!==undefined)p.models=checkedModels(d.models);
}
export function summary(state,today){
  const {prefs,cards,days}=state, list=all(state);
  let streak=0;
  for(let d=days[today]?.checked?today:shift(today,-1);days[d]?.checked;d=shift(d,-1))streak++;
  const book=[],stats={};
  for(const stage of exams) {
    const topics={};
    const info=stats[stage]={total:0,done:0,correct:0,due:0,originals:0,variants:0,topics};
    for(const q of list.filter(x=>x.stage===stage)){
      const c=cards[q.id] || {};
      info.total++;
      if(q.family)info.variants++;else if(!q.provider)info.originals++;
      const part=topics[q.topic]??={total:0,done:0,correct:0};
      part.total++;
      if(c.n){
        info.done++;part.done++;
        if(c.lastOK){info.correct++;part.correct++;}
        if(c.due<=today)info.due++;
      }
      if(c.n || c.star)book.push({id:q.id,stage,topic:q.topic,zh:q.zh.slice(0,115),ja:q.ja.slice(0,115),...c});
    }
  }
  return {prefs,stats,tracks,book,today,streak,weeklyDue:!!state.weekly &&
    !(Date.parse(state.report?.checkedAt) > Date.now()-7*86400000),
    days:Object.fromEntries(Object.keys(days).map(d=>[d,dayStats(state,d)])),
    checkins:Object.values(days).filter(d=>d.checked).length, daily:dayStats(state,today)};
}
export function current(s,token) {
  const session=s.sessions[s.prefs.stage];
  must(session && (!token || token===session.token),'另一窗口切换了练习，请刷新后继续。');
  const q=all(s).find(x=>x.id===session.id);
  must(q,'题目已更改，请切换练习。');
  return {session,q};
}
export function move(s,d,today) {
  const stage=s.prefs.stage, prev=s.sessions[stage];
  let topic=d.topic??prev?.topic??'', level=d.level??prev?.level??0;
  let mode=d.mode??prev?.mode??'mixed';
  must(['mixed','wrong','star','due','new','original','variant'].includes(mode)&&[0,1,2,3].includes(level));
  const list=all(s).filter(q=>q.stage===stage);
  let chosen;
  if(d.id){
    chosen=list.find(q=>q.id===d.id);
    must(chosen,'找不到此题。');
    if (d.id!==prev?.id || d.preserveFilter!==true) { topic='';level=0; }
  } else {
    const previous=list.find(q=>q.id===prev?.id);
    if(d.same){
      must(previous?.family,'当前题没有离线变式。请选择计算变式或用 AI 出同类题。');
      mode='variant';topic='';level=0;
    }
    const group=list.filter(q=>(!topic||q.topic===topic)&&(!level||q.level===level)&&(!d.same||q.family===previous.family));
    must(group.length,'没有符合条件的题，请调整知识点或难度。');
    const cards=s.cards, item=q=>cards[q.id]||{};
    let pool=group.filter(q=>{
      const c=item(q);
      return mode==='mixed'||(mode==='new'&&!c.n)||(mode==='original'&&!q.family&&!q.provider)||
        (mode==='variant'&&q.family)||(mode==='wrong'&&c.wrong)||(mode==='star'&&c.star)||(mode==='due'&&c.due<=today);
    });
    must(pool.length,mode==='original'||mode==='variant'?'此筛选下没有对应题型，请更换知识点或难度。':'这一组练完了，切换到综合练习继续吧。');
    if(pool.length>1&&prev)pool=pool.filter(q=>q.id!==prev.id);
    const todaySet=new Set(s.days[today]?.ids||[]);
    function order(q) {
      const c=item(q);
      if(!todaySet.has(q.id)){
        if(c.wrong)return 0;
        if(c.due<=today)return 1;
        if(!c.n)return 2;
        return 3;
      }
      return c.wrong?4:5;
    }
    // Each formula gets one chance per round regardless of its variant count.
    // First try unseen families before returning to fresh items in known ones.
    const family=q=>q.family||q.id;
    const used=new Map();
    for(const q of list)if(item(q).n)used.set(family(q),(used.get(family(q))||0)+1);
    const bucket=Math.min(...pool.map(order));
    let ties=pool.filter(q=>order(q)===bucket);
    if(previous?.family && !d.same && ties.some(q=>q.family!==previous.family))
      ties=ties.filter(q=>q.family!==previous.family);
    const rank=q=>bucket===2?(used.get(family(q))||0):(item(q).at||0);
    const min=Math.min(...ties.map(rank));
    ties=ties.filter(q=>rank(q)===min);
    const groups=new Map();
    for(const q of ties){
      if(!groups.has(family(q)))groups.set(family(q),[]);
      groups.get(family(q)).push(q);
    }
    const pick=a=>a[Math.floor(Math.random()*a.length)];
    chosen=!prev && !topic && !level && mode==='mixed' && !used.size ? ties[0] : pick(pick([...groups.values()]));
  }
  s.sessions[stage]={id:chosen.id,token:randomUUID(),mode,topic,level};
}
export function view(s,today) {
  const {session,q}=current(s);
  const {answer,why,hint,...visible}=q;
  const graded=session.pick!==undefined;
  return {...summary(s,today),session,question:{...visible,
    star:!!s.cards[q.id]?.star, hint:session.hinted||graded?hint:undefined,
    ...(graded?{answer,why,ok:session.pick===answer}:{})},
    chat:(s.chats[q.id]||[]).filter(x=>graded||x.token===session.token)};
}
export function recordAttempt(s,id,correct,today){
  const row=s.days[today]??={ids:[],attempts:0,hits:0};
  const first=!row.ids.includes(id);
  if(first)row.ids.push(id);
  row.attempts++;row.hits+=Number(correct);
  checkGoal(s,today);
  return first;
}
export function grade(s,d,today) {
  const {session,q}=current(s,d.token);
  must(session.pick===undefined,'这题已经提交过了。');
  must([0,1,2,3].includes(d.pick),'请选 A、B、C 或 D。');
  const c=s.cards[q.id]??={}, correct=d.pick===q.answer;
  const first=recordAttempt(s,q.id,correct,today);
  c.n=(c.n||0)+1;c.hits=(c.hits||0)+Number(correct);
  c.at=Date.now();c.lastOK=correct;c.pick=d.pick;c.wrong=!correct;
  c.run=correct?Math.min(7,(c.run||0)+Number(first||!c.run)):0;
  c.due=shift(today,[0,1,3,7,14,30,60,90][c.run]);
  session.pick=d.pick;
}

