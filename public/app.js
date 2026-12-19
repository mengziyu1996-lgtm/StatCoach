import {call} from './bridge.js';
import {icon} from './icons.js';
import {materialShelf} from './materials.js';
const $=s=>document.querySelector(s), app=$('#app'), panel=$('#panel');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(action,content,cls='',attr='')=>`<button class="${cls}" data-action="${action}" ${attr}>${content}</button>`;
const opts=(values,current)=>Object.entries(values).map(([id,text])=>`<option value="${esc(id)}" ${String(current)===id?'selected':''}>${esc(text)}</option>`).join('');
const pct=(n,t)=>t?Math.round(n/t*100)+'%':'—';
const disabled=v=>v?'disabled':'';
const shortModel={auto:'自动',codex:'Codex',claude:'Claude',gemini:'Gemini',ollama:'Ollama'};
const langs={both:'中日对照',ja:'日本語',zh:'中文'},levels=['全部难度','入门','标准','提高'];
const modes={mixed:'综合练习',new:'只练新题',original:'独立题',variant:'计算变式',wrong:'错题重练',star:'收藏练习',due:'到期复习'};
const quick=['给我一点思路','解释题中术语','举个类似例子'];
const details=['分步讲解这道题','其他选项错在哪？','在论文中怎么用？'];
const weekdays='一二三四五六日';
let v,page='practice',selection,toastHandle,month,activity,dialogId,draft='',panelData,modelInfo,bookFilter='all';
const shelf=materialShelf({esc,btn,toast,draw:()=>{if(page==='materials')render();},refresh:()=>update('boot')});
function toast(message){
  clearTimeout(toastHandle);
  $('#toast').textContent=message;$('#toast').hidden=false;
  toastHandle=setTimeout(()=>$('#toast').hidden=true,3400);
}
function dayKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const dayDate=day=>new Date(day+'T12:00:00');
function head(){
  const wrong=v.book.filter(x=>x.wrong).length;
  $('#nav').innerHTML=[['practice','play','练习台'],['materials','shelf','真题教材'],['wrong','wrong','错题本'],['star','star','收藏'],['stats','stats','学习记录']].map(([key,i,title])=>btn(key,icon(i,17)+title+(key==='wrong'&&wrong?`<small>${wrong}</small>`:''),page===key?'active':'')).join('');
  const {route,models}=v.prefs;
  $('#tools').innerHTML=btn('models',icon('model',17)+`<span>模型 · ${esc(models[route]||shortModel[route])}</span>`+icon('down',14),'modelBtn',`title="选择模型和查看额度"`)+btn('daily',icon('calendar',17)+(v.daily.checked?'已打卡':'打卡'),'outline');
}
function plot(){
  const y=x=>110-86*Math.exp(-((x-166)**2)/5100);
  let bars='',line='';
  for(let x=0;x<=322;x+=14)bars+=`<rect x="${x}" y="${y(x)+7}" width="10" height="${Math.max(0,117-y(x)-7)}"/>`;
  for(let x=0;x<335;x+=2)line+=(x?' L':'M')+x+' '+y(x);
  return `<svg viewBox="0 0 336 132" aria-hidden="true" class="plot"><defs><linearGradient id="bars" x2="0" y2="1"><stop stop-color="#c4ed96" stop-opacity=".65"/><stop offset="1" stop-color="#b2f2c3" stop-opacity=".05"/></linearGradient></defs>
  <g stroke="#9ddbb8" opacity=".22" stroke-width=".8"><path d="M4 117H330M4 89H330M4 61H330M4 33H330"/>${Array.from({length:11},(_,i)=>`<path d="M${26+i*28} 8v112"/>`).join('')}</g>
  <g fill="url(#bars)">${bars}</g><path d="${line}" fill="none" stroke="#d5f78a" stroke-width="2.3"/>
  <path d="M166 13V123" stroke="#daf5aa" stroke-dasharray="4 4"/><circle cx="166" cy="24" r="4" fill="#d5f78a"/></svg>`;
}
function banner(){
  const {stage,track}=v.prefs;
  const step=(id,n)=>btn('stage',`<em>${n}</em><span>${esc(v.tracks[id].name)}</span>`,stage===id?'current':'',`data-id="${id}"`);
  return `<div class="banner">${plot()}<div class="routeText">${btn('routes',icon('route',16)+v.tracks[track].label+icon('down',14),'routeBtn','title="切换学习路线"')}
    <div class="steps">${step('base',1)}${icon('arrow',21)}${step(track,2)}</div>
    </div></div>`;
}
function daily(){
  const {daily:d,prefs:p,streak}=v;
  const today=dayDate(v.today);
  const start=today.getDate()-(today.getDay()+6)%7;
  const week=[...weekdays].map((name,i)=>{
    const date=new Date(today);date.setDate(start+i);
    const key=dayKey(date),done=v.days[key]?.checked;
    return `<span class="${key===v.today?'today':''} ${done?'done':''}">${name}<b>${done?icon('check',16):date.getDate()}</b></span>`;
  }).join('');
  const n=Math.min(1,d.count/p.goal);
  return `<section class="card daily"><div class="line"><h3>今日目标</h3>${btn('daily',icon('pencil',14)+'调整','text')}</div>
    <div class="progressText"><strong>${d.count}</strong><span>/ ${p.goal} 题</span><span class="streak">${d.checked?icon('check',15):''}连续 ${streak} 天</span></div>
    <div class="meter"><i style="width:${100*n}%"></i></div><button class="week" data-action="daily" title="查看打卡日历">${week}</button></section>`;
}
function tutor(){
  const answered=v.session.pick!==undefined;
  const suggestions=answered?details:quick;
  const log=v.chat.map(turn=>`<div class="mine">${esc(turn.text)}</div><div class="reply"><small>${esc(turn.model)}</small>${esc(turn.reply)}</div>`).join('');
  return `<section class="card tutor">
    <div class="line"><h3>${icon('magic',20)}AI 助教</h3>${btn('models',esc(shortModel[v.prefs.route])+icon('down',13),'tag')}</div>
    ${log?`<div class="chat">${log}</div>`:`<p class="description">${answered?'想知道为什么？可以从某一步开始问。':'卡住了？交卷前只给思路和提示。'}</p>`}
    <div class="suggestions">${answered?btn('verify','独立复核','chip','title="使用所选模型重新解题，不提供答案或聊天记录"'):''}${suggestions.slice(0,log?1:3).map(t=>btn('ask',esc(t),'chip',`data-text="${esc(t)}"`)).join('')}</div>
    <div class="composer"><textarea rows="2" maxlength="900" id="ask" placeholder="问问这道题…" aria-label="追问助教">${esc(draft)}</textarea>${btn('ask',icon('send',18),'send','title="发送追问"')}</div>
    ${btn('generate',icon('reload',16)+'AI 出一道同类题','outline variation')}
    </section>`;
}
function choiceText(raw){
  if(v.question.family==='ml-s22'&&/^[ABCD]$/.test(raw))return (v.prefs.lang==='ja'?'クラス ':'类别 ')+raw;
  const pair=raw.split(/\s+／\s+/);
  if(pair.length!==2)return esc(raw);
  return v.prefs.lang==='both'?`${esc(pair[0])}<small>${esc(pair[1])}</small>`:esc(pair[v.prefs.lang==='ja'?0:1]);
}
function question(){
  const {question:q,prefs:p,session:s}=v, done=s.pick!==undefined;
  const long=q.choices.some(x=>x.length>15);
  const opt=q.choices.map((raw,i)=>{
    const selected=done?s.pick===i:selection===i;
    const state=done?i===q.answer?'correct':selected?'incorrect':'':selected?'selected':'';
    return btn('pick',`<b>${'ABCD'[i]}</b><span>${choiceText(raw)}</span>${state==='correct'?icon('check'):state==='incorrect'?icon('close'):''}`,
      'choice '+state,`data-i="${i}" ${disabled(done)} aria-pressed="${selected}"`);
  }).join('');
  const count=v.stats[q.stage];
  const mark=q.provider?`AI 生成 · ${esc(q.model)} · 请复核`:`${esc(v.tracks[q.stage].name)}　·　自编${q.family?'计算变式':'独立题'} #${esc(q.id.split('-').at(-1))}　·　已练 ${count.done} / ${count.total}`;
  return `<section class="card question">
    <div class="qtop"><div>${btn('filter',icon('adjust',16)+modes[s.mode]+icon('down',14),'drop')}
    <span class="sep"></span><span class="topic">${esc(q.topic)}</span><span class="level l${q.level}">${levels[q.level]}</span></div>
    <div><label class="lang">${icon('lang',17)}<select id="lang" aria-label="题目语言">${opts(langs,p.lang)}</select></label>
    ${btn('toggleStar',icon('star',21,q.star),'bookmark '+(q.star?'saved':''),`title="${q.star?'取消收藏':'收藏本题'}"`)}</div></div>
    <div class="qbody">
      <div class="meta"><span>${mark}</span>${s.level||s.topic?btn('reset','清除筛选 '+icon('close',13),'text'):''}</div>
      <h2 lang="${p.lang==='zh'?'zh':'ja'}">${esc(p.lang==='zh'?q.zh:q.ja)}</h2>
      ${p.lang==='both'?`<p class="translation">${esc(q.zh)}</p>`:''}
      <div class="options${long?' long':''}">${opt}</div>
      ${done?`<div class="feedback ${q.ok?'right':'miss'}"><h3>${icon(q.ok?'check':'wrong',19)}${q.ok?'答对了':'本题选 '+ 'ABCD'[q.answer]+'，你选了 '+ 'ABCD'[s.pick]}</h3><p>${esc(q.why)}</p><small>${q.ok?'下次复习日 '+v.book.find(c=>c.id===q.id).due:'已加入错题本，答对后自动移出。'}</small></div>`:
        q.hint?`<div class="hint">${icon('tip',19)}<span>${esc(q.hint)}</span></div>`:''}
    </div>
    <div class="actions">${done?btn('retry',icon('reload',16)+'再练一次','text'):btn('hint',icon('tip',18)+(q.hint?'已显示提示':'看提示'),'text',disabled(q.hint))}
    <div>${done?(q.family?btn('similar','同组再练','light'):''):btn('next','换一题','light')}${done?btn('next','下一题'+icon('arrow'),'primary'):btn('submit','提交答案'+icon('arrow'),'primary',disabled(selection==null))}</div></div>
    </section>`;
}
function practice(){
  return `<div class="workspace"><div class="leftcol">${banner()}${question()}
    <div class="keys"><kbd>A</kbd> – <kbd>D</kbd> 选择答案 <span></span><kbd>Enter</kbd> 提交或下一题 <span></span><kbd>H</kbd> 提示</div>
    </div><aside>${daily()}${tutor()}</aside></div>`;
}
function library(){
  const label={wrong:'错题本',star:'我的收藏',stats:'学习记录'}[page];
  const rows=v.book.filter(c=>page==='stats'?c.n:c[page]).filter(c=>bookFilter==='all'||c.stage===bookFilter).sort((a,b)=>(b.at||0)-(a.at||0));
  const stages=Object.keys(v.tracks);
  const filter=`<select id="bookFilter" aria-label="筛选考试">${opts({all:'全部考试',...Object.fromEntries(stages.map(k=>[k,v.tracks[k].name]))},bookFilter)}</select>`;
  const items=rows.map(r=>btn('open',`<div><div class="entryTags"><strong>${v.tracks[r.stage].name}</strong><span>${esc(r.topic)}</span>${r.star?icon('star',15,true):''}</div><p>${esc(v.prefs.lang==='ja'?r.ja:r.zh)}</p></div>
    <span>${r.n?`${r.hits} / ${r.n} 次答对`:'尚未作答'}</span>`+icon('right',17),'entry',`data-id="${esc(r.id)}" data-stage="${r.stage}"`)).join('');
  let cards='';
  if(page==='stats'){
    const n=Object.values(v.days).reduce((a,d)=>a+d.attempts,0);
    const h=Object.values(v.days).reduce((a,d)=>a+d.hits,0);
    cards=`<div class="figures">${[[v.checkins+' 天','累计打卡'],[v.streak+' 天','连续打卡'],[n+' 次','累计作答'],[pct(h,n),'答题正确率']].map(([val,k])=>`<div><small>${k}</small><b>${val}</b></div>`).join('')}</div>
    <div class="cards">${stages.map(id=>{
      const s=v.stats[id];
      return `<div class="card overview"><div class="line"><h3>${v.tracks[id].name}</h3>${btn('stage','去练习'+icon('right',14),'text',`data-id="${id}"`)}</div><p>${v.tracks[id].label} · 已练 ${s.done} / ${s.total} 题</p><div class="meter"><i style="width:${pct(s.done,s.total)}"></i></div>
        <details><summary>各知识点最近一次答对题数</summary>${Object.entries(s.topics).map(([key,t])=>`<div class="line mini"><span>${esc(key)}</span><b>${t.correct} / ${t.total}</b></div>`).join('')}</details>
        ${s.due?btn('due',icon('clock',15)+s.due+' 题到期，开始复习','light',`data-id="${id}"`):''}</div>`;
    }).join('')}</div>`;
  }
  return `<div class="library"><div class="line"><h1>${label}</h1>${btn('practice',icon('left',15)+'回到当前题','outline')}</div>${cards}
    <div class="card"><div class="line listHead"><h3>${page==='stats'?'练习过的题目':page==='wrong'?'答对后自动移出':'已收藏'} · ${rows.length} 题</h3>${filter}</div>
      ${items||`<div class="empty">${icon(page==='wrong'?'check':page==='star'?'star':'play',34)}<p>${page==='wrong'?'暂时没有待订正的题目':page==='star'?'点击题目右上角的星标，即可在这里重练':'完成练习后，这里会显示答题记录'}</p>${btn('practice','去练习','primary')}</div>`}
    </div></div>`;
}
function render(){
  head(); app.innerHTML=page==='practice'?practice():page==='materials'?shelf.render():library();
  if(page==='materials')shelf.restore();
  const chat=$('.chat');if(chat)chat.scrollTop=chat.scrollHeight;
}
function modal(key,title,html,wide=false){
  dialogId=key;
  panel.className=wide?'wide':'';
  panel.innerHTML=`<div class="line dhead"><h2>${title}</h2>${btn('dismiss',icon('close',20),'iconBtn','title="关闭窗口"')}</div><div class="dcontent">${html}<div class="error" role="alert"></div></div>`;
  if(!panel.open)panel.showModal();
}
function closeModal(){dialogId='';panel.close();}
function routes(){
  modal('routes','选择学习路线',`<p>三条路线共享 2 级基础进度。点击任一阶段即可练习。</p>`+
    ['research','career','ml'].map(id=>{
      const item=v.tracks[id],s=v.stats[id];
      return `<div class="routeBox ${v.prefs.track===id?'active':''}"><div class="line"><h3>${item.label}</h3><small>进阶已练 ${s.done} / ${s.total}</small></div>
        <div class="routeSteps">${btn('changeTrack','統計検定 2級','light',`data-track="${id}" data-id="base"`)}${icon('arrow')}${btn('changeTrack',item.name,'light',`data-track="${id}" data-id="${id}"`)}</div></div>`;
    }).join(''));
}
function dailyDialog(initial=false){
  if(initial)month=dayDate(v.today),month.setDate(1);
  const year=month.getFullYear(),m=month.getMonth();
  const first=(month.getDay()+6)%7,last=new Date(year,m+1,0).getDate();
  const calendar=Array.from({length:last},(_,i)=>{
    const day=dayKey(new Date(year,m,i+1)),d=v.days[day];
    return `<div title="${day} · ${d?.count||0} 题" class="${d?.checked?'checked':d?.count?'touched':''} ${day===v.today?'now':''}">${i+1}</div>`;
  }).join('');
  const goal=!initial&&$('#goal')?$('#goal').value:v.prefs.goal;
  modal('daily','打卡日历',`<div class="counts">连续 <b>${v.streak}</b> 天　累计 <b>${v.checkins}</b> 天　今天 <b>${v.daily.count}</b> 题</div>
  <div class="line month">${btn('prevMonth',icon('left'),'iconBtn','title="上个月"')}<b>${year} 年 ${m+1} 月</b>${btn('nextMonth',icon('right'),'iconBtn','title="下个月"')}</div>
  <div class="calendar">${[...weekdays].map(name=>`<small>${name}</small>`).join('')}${'<div></div>'.repeat(first)}${calendar}</div>
  <p>绿色代表已打卡，圆点代表已练习。每日同题只计一次。完成 1 题可手动打卡，达到目标自动打卡。</p>
  <div class="line"><label for="goal">每日目标</label><input id="goal" type="number" value="${esc(goal)}" min="1" max="500">${btn('saveGoal','保存目标','light')}</div>
  ${btn('checkin',v.daily.checked?icon('check')+'今天已打卡':'今日打卡','primary full',disabled(v.daily.checked||!v.daily.count))}`);
}
function filterDialog(){
  const {session:s,stats,prefs:p}=v;
  modal('filter','安排练习',`<div class="form"><label>练习方式<select id="mode">${opts(modes,s.mode)}</select></label>
  <label>知识点<select id="topic">${opts({'':'全部知识点',...Object.fromEntries(Object.keys(stats[p.stage].topics).map(t=>[t,t]))},s.topic)}</select></label>
  <label>难度<select id="level">${opts(levels,s.level)}</select></label></div>
  <p>本门含 ${stats[p.stage].originals} 道独立题和 ${stats[p.stage].variants} 道计算变式。综合练习先复习，再优先安排没做过的题型。计算变式答完后可以点「同组再练」。</p>${btn('applyFilter','开始练习'+icon('arrow'),'primary full')}`);
}
const statuses={missing:'未检测到',auth:'请登录',unknown:'额度未知',ok:'已连接',ready:'可用',empty:'暂无模型'};
function modelDialog(info,loading=false){
  const {route,models}=panelData;
  modal('models','选择模型',`<div class="line"><span class="muted">${loading?'正在读取本机模型和额度…':'选择具体模型会固定入口。需要轮换时再选自动调度。'}</span>${btn('refresh',icon('reload',15)+'刷新','text',disabled(loading))}</div>
  <label class="provider auto"><input type="radio" name="route" value="auto" ${route==='auto'?'checked':''}><span><b>自动调度</b><small>按可用额度在三路云端 CLI 间切换${info?.next?' · 优先 '+shortModel[info.next]:''}</small></span></label>
  ${['codex','claude','gemini','ollama'].map(id=>{
    const pool=info?.pools.find(x=>x.id===id),list=info?.catalog[id]||[];
    const msg=pool?.windows?.length?pool.windows.map(w=>(w.label==='weekly'?'周':w.label)+'剩余 '+pct(w.remaining,1)).join(' · '):statuses[pool?.status]||'';
    const name={codex:'Codex',claude:'Claude Code',gemini:pool?.cli==='gemini'?'Gemini CLI':'Antigravity · Gemini',ollama:'Ollama · 本地'}[id];
    const value=models[id]||'';
    const manual=value&&!list.includes(value);
    return `<div class="provider"><label><input type="radio" value="${id}" name="route" ${route===id?'checked':''}><b>${name}</b><small>${esc(msg)}</small></label>
      <select data-model="${id}" aria-label="${name} 模型">${opts({'':pool?.model?'默认 · '+pool.model:'默认模型',...Object.fromEntries(list.map(m=>[m,m])),custom:'手动填写模型 ID…'},manual?'custom':value)}</select>
      <input type="text" id="custom-${id}" value="${esc(manual?value:'')}" placeholder="模型 ID" maxlength="96" ${manual?'':'hidden'}></div>`;
  }).join('')}
  <p>出题或追问会向所选模型发送本题相关内容。自动模式可能切换服务。Ollama 仅使用本机模型，不转到云端。</p>
  ${btn('saveModels',route==='auto'?'保存自动调度':'使用 '+shortModel[route],'primary full')}`,true);
}
function readForm(){
  const models={};
  document.querySelectorAll('[data-model]').forEach(field=>{
    const id=field.dataset.model;
    const value=field.value==='custom'?$('#custom-'+id).value.trim():field.value;
    if(value)models[id]=value;
  });
  return {route:$('[name=route]:checked').value,models};
}
async function fetchModels(refresh=false){
  if(refresh)panelData=readForm();
  else panelData={route:v.prefs.route,models:{...v.prefs.models}};
  const request=panelData;
  modelDialog(modelInfo,true);
  try{modelInfo=await call('models',{refresh});}
  catch(e){toast(e.message);}
  if(dialogId==='models'&&panel.open&&panelData===request){
    panelData=readForm();
    modelDialog(modelInfo);
  }
}
function showError(e){
  const el=panel.open&&$('.error');
  if(el)el.textContent=e.message;
  else toast(e.message);
}
async function update(path,data={},signal){
  const old=v;
  v=await call(path,data,signal);
  if(old?.session.token!==v.session.token){selection=null;draft='';}
  if(panel.open)closeModal();
  if(['move','generate','grade'].includes(path)||data.stage)page='practice';
  render();
  if(old?.session.token!==v.session.token)window.scrollTo(0,0);
  if(!old?.daily.checked&&v.daily.checked&&old)toast('已打卡 · 连续 '+v.streak+' 天');
}
async function runAI(path,text){
  activity=new AbortController();
  modal('busy',path==='generate'?'正在生成同类题':'助教正在思考',`<div class="waiting"><i></i>正在调用${v.prefs.route==='auto'?'自动选择的模型':esc(shortModel[v.prefs.route])}…</div>${btn('dismiss','取消请求','outline full')}`);
  try{
    await update(path,{text,token:v.session.token},activity.signal);
    draft='';render();
    if(path!=='generate')$('.chat')?.scrollIntoView({block:'nearest'});
    if(v.ai?.skipped?.length)toast('已切换到 '+shortModel[v.ai.provider]);
  }catch(e){
    if(dialogId==='busy')closeModal();
    toast(e.message);
  }finally{activity=null;}
}
let changing=false;
async function act(action,el){
  if(action==='dismiss'){activity?.abort();closeModal();return;}
  if(changing||activity||!v)return;
  const token=v.session.token, done=v.session.pick!==undefined;
  const d=el?.dataset||{};
  const reset={mode:'mixed',topic:'',level:0};
  if(action==='materials'){
    await shelf.load(v.prefs.stage);page='materials';window.scrollTo(0,0);
    return update('boot');
  }
  if(action.startsWith('ref-')){
    if(action==='ref-check')return shelf.check(true);
    changing=true;
    try{return await shelf.act(action.slice(4),d.ref);}finally{changing=false;}
  }
  if(['practice','wrong','star','stats'].includes(action)){
    page=action;bookFilter='all';window.scrollTo(0,0);
    return update('boot');
  }
  if(action==='pick'){
    if(!done){
      selection=+d.i;
      document.querySelectorAll('.choice').forEach((b,i)=>{
        b.classList.toggle('selected',i===selection);
        b.setAttribute('aria-pressed',String(i===selection));
      });
      $('[data-action=submit]').disabled=false;
    }
    return;
  }
  if(action==='routes')return routes();
  if(action==='filter')return filterDialog();
  if(action==='daily')return dailyDialog(true);
  if(['prevMonth','nextMonth'].includes(action)){
    month.setMonth(month.getMonth()+(action==='nextMonth'?1:-1));return dailyDialog();
  }
  if(['models','refresh'].includes(action))return fetchModels(action==='refresh');
  if(action==='ask'){
    const text=(d.text||draft).trim();
    if(!text){$('#ask').focus();return;}
    return runAI('tutor',text);
  }
  if(action==='generate')return runAI('generate');
  if(action==='verify'&&done)return runAI('verify');
  changing=true;
  try{
    switch(action){
      case 'changeTrack':await update('settings',{track:d.track,stage:d.id});break;
      case 'stage':await update('settings',{stage:d.id});break;
      case 'lang':await update('settings',{lang:el.value});break;
      case 'book':bookFilter=el.value;render();break;
      case 'toggleStar':await update('star',{token});break;
      case 'submit':
        if(done||selection==null)return;
        await update('grade',{token,pick:selection});
        $('.actions')?.scrollIntoView({block:'nearest'});break;
      case 'next':
        try{await update('move');}
        catch(e){
          if(v.session.mode!=='mixed'&&e.message.includes('练完')){
            await update('move',reset);toast('本组已完成，回到综合练习');
          }else throw e;
        }break;
      case 'reset':await update('move',reset);break;
      case 'similar':await update('move',{same:true});break;
      case 'retry':await update('move',{id:v.question.id,mode:v.session.mode,preserveFilter:true});break;
      case 'hint':if(!done){await update('hint',{token});$('.actions')?.scrollIntoView({block:'nearest'});}break;
      case 'open':await update('move',{stage:d.stage,id:d.id,mode:page==='stats'?'mixed':page});break;
      case 'due':await update('move',{...reset,stage:d.id,mode:'due'});break;
      case 'applyFilter':await update('move',{topic:$('#topic').value,level:+$('#level').value,mode:$('#mode').value});break;
      case 'saveGoal':await update('settings',{goal:Number($('#goal').value)});break;
      case 'checkin':await update('checkin');break;
      case 'saveModels':{
        const data=readForm();
        if(data.route!=='auto'&&$('[data-model="'+data.route+'"]').value==='custom'&&!data.models[data.route])
          throw new Error('请填写模型 ID 或选择默认模型。');
        await update('settings',data);toast('模型设置已保存');break;
      }
    }
  } finally {changing=false;}
}
const go=(action,target)=>act(action,target).catch(showError);
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-action]');
  if(btn){e.preventDefault();go(btn.dataset.action,btn);}
});
panel.addEventListener('cancel',()=>{activity?.abort();dialogId='';});
function selectProvider(id){
  $('[name=route][value="'+id+'"]').checked=true;
  $('[data-action=saveModels]').textContent=id==='auto'?'保存自动调度':'使用 '+shortModel[id];
}
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='lang')go('lang',el);
  if(el.id==='bookFilter')go('book',el);
  if(el.name==='route')selectProvider(el.value);
  if(el.dataset.model){
    selectProvider(el.dataset.model);
    const input=$('#custom-'+el.dataset.model);
    input.hidden=el.value!=='custom';
    if(!input.hidden)input.focus();
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='refNumber')shelf.input(e.target);
  if(e.target.id==='ask')draft=e.target.value;
  if(e.target.id.startsWith('custom-'))selectProvider(e.target.id.slice(7));
});
document.addEventListener('keydown',e=>{
  if(!panel.open&&e.target.id==='refNumber'&&e.key==='Enter'&&!e.isComposing&&e.target.value.trim())return go('ref-grade');
  if(panel.open||page!=='practice'||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
  if(e.target.id==='ask'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();go('ask');return;}
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||!v)return;
  const key=e.key.toUpperCase();
  if(/^[ABCD1-4]$/.test(key))go('pick',{dataset:{i:'ABCD1234'.indexOf(key)%4}});
  if(key==='H')go('hint');
  if(key==='ENTER'&&(!e.target.closest('button,a')||e.target.closest('.choice'))){
    e.preventDefault();go(v.session.pick!==undefined?'next':'submit');
  }
});
window.addEventListener('focus',()=>{
  if(v&&page!=='materials'&&!panel.open&&!changing&&!activity)update('boot').catch(showError);
});
setInterval(()=>{
  if(v&&!panel.open&&!changing&&!activity&&v.today!==dayKey(new Date()))update('boot').catch(showError);
},30000);
update('boot').then(()=>{if(v.weeklyDue)shelf.check().catch(showError);}).catch(e=>app.textContent=e.message);

