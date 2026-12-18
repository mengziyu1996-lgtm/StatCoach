import { randomUUID } from 'node:crypto';
import { readCatalog } from './catalog.js';
import { findTools, CoachError } from './providers.js';
import { createCoach } from './router.js';
import { store } from './store.js';
import { localDay, all, current, view, manual, preferences, grade, move, tracks, must } from './practice.js';

export function service({db=store(),now=localDay,coach,load=()=>readCatalog(findTools())}={}){
  let pending, cache, expiry=0;
  async function models(refresh) {
    coach??=createCoach();
    if(!refresh && cache && Date.now()<expiry)return cache;
    pending??=Promise.all([coach.status(refresh),load()]).then(([status,catalog])=>{
      cache={...status,catalog};
      expiry=Date.now()+300000;
      return cache;
    }).finally(()=>{pending=null;});
    return pending;
  }
  async function ai(path,data,signal){
    const initial=db.read();
    const {q,session}=current(initial,data.token);
    const {route,models}=initial.prefs;
    const answered=session.pick!==undefined;
    const question={ja:q.ja,zh:q.zh,choices:q.choices};
    const req={mode:path,route,models,exam:tracks[q.stage].name,question,topic:q.topic,level:q.level};
    if(path==='tutor'){
      must(typeof data.text==='string'&&data.text.trim()&&data.text.length<=900,'请输入 1 到 900 字的追问。');
      req.text=data.text.trim();
      req.answered=answered;
      if(answered)Object.assign(question,{answer:'ABCD'[q.answer],student:'ABCD'[session.pick],why:q.why});
      req.messages=(initial.chats[q.id]||[]).filter(x=>answered||x.token===session.token).slice(-4).map(({text,reply})=>({text,reply}));
    }else {
      req.avoid=[q.ja,...all(initial).filter(t=>t.topic===q.topic&&t.id!==q.id).slice(-6).map(t=>t.ja)];
    }
    coach??=createCoach();
    const result=await coach.ask(req,{signal});
    if(signal?.aborted)throw new CoachError('aborted','已取消请求。');
    const {provider,model,skipped,...payload}=result;
    return db.change(s=>{
      const check=current(s,session.token);
      must(check.session.pick===session.pick,'答题状态已改变，请重新请求。');
      if(path==='tutor'){
        const log=s.chats[q.id]??=[];
        log.push({text:req.text,reply:payload.reply,provider,model,token:session.token});
        if(log.length>8)log.shift();
        check.session.chatStarted=true;
      }else{
        must(!all(s).some(item=>item.ja===payload.ja||item.zh===payload.zh),'题库已有这道题，请再生成一次。');
        const id=q.stage+'-ai-'+randomUUID();
        s.generated.push({...payload,id,topic:q.topic,level:q.level,stage:q.stage,provider,model});
        move(s,{id,mode:'mixed'},now());
      }
      return {...view(s,now()),ai:{provider,model,skipped}};
    });
  }
  return async function app(path,data={},signal){
    if(['grade','hint','star','tutor','generate'].includes(path))
      must(typeof data.token==='string' && data.token.length>0,'请重新打开当前练习。');
    if(path==='models')return models(data.refresh===true);
    if(['generate','tutor'].includes(path))return ai(path,data,signal);
    const today=now();
    if(path==='boot'){
      const s=db.read();
      if(s.sessions[s.prefs.stage])return view(s,today);
    }
    return db.change(s=>{
      switch(path){
        case 'settings':preferences(s,data,today);break;
        case 'boot': break;
        case 'checkin':manual(s,today);break;
        case 'grade':grade(s,data,today);break;
        case 'hint':current(s,data.token).session.hinted=true;break;
        case 'star':{
          const {q}=current(s,data.token);
          const card=s.cards[q.id]??={};card.star=!card.star;break;
        }
        case 'move':
          if(data.stage)preferences(s,{stage:data.stage},today);
          move(s,data,today);
          break;
        default:must(false,'无效操作。');
      }
      if(!s.sessions[s.prefs.stage])move(s,{},today);
      return view(s,today);
    });
  };
}

