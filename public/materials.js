import {call} from './bridge.js';
import {icon} from './icons.js';

export function materialShelf({esc,btn,toast,draw,refresh}){
  const stages={base:'統計検定 2級',research:'準1級',career:'DS検定 ★',ml:'DS発展',extra:'1級 进阶'};
  const kinds={past:'历年真题',sample:'官方样题',book:'教材配套',online:'在线教材',screen:'界面示例'};
  const access={free:'免费原文',owned:'需原书',reference:'书目与试读'};
  const checks={baseline:'首次记录',same:'无变化',changed:'有变化',failed:'读取失败'};
  const link=(url,label,cls='')=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="${cls}">${esc(label)} ↗</a>`;
  const action=(id,text,cls='',value='')=>btn('ref-'+id,text,cls,`data-ref="${esc(value)}"`);
  const wrong=i=>i.last?.correct===false;
  let data,stage,selected,index,result,answer='',checking=false,reportOpen=false,position=0,positionX=0;
  const list=()=>data.catalog.filter(x=>x.stage===stage);
  const active=()=>list().find(x=>x.id===selected)||list()[0];
  function select(entry,at){
    selected=entry.id;
    index=at??Math.max(0,entry.items.findIndex(i=>!i.last));
    result=null;answer='';
  }
  async function load(initial){
    data=await call('materials');
    if(!stage){stage=initial;select(active());}
  }
  function updates(){
    const report=data.report;
    const changed=report?.rows.filter(row=>row.status==='changed').length;
    const summary=report?new Date(report.checkedAt).toLocaleDateString('zh-CN')+' 已检查':'尚未检查';
    const table=report?.rows.map(row=>`<div class="refReport">
      ${link(row.url.startsWith('https://api.github.com/')?'https://github.com/mengziyu1996-lgtm/StatCoach/releases/latest':row.url,row.title)}
      <b class="${row.status}">${checks[row.status]}</b><span>${esc(row.note)}</span></div>`).join('');
    return `<div class="refUpdates card">
      <div class="refRow">${action('report',icon('reload',16)+' 来源与版本'+icon('down',15),'text')}
      <span>${summary}${changed?' · '+changed+' 项变化':''}</span>
      ${action('weekly','每周检查 · '+(data.weekly?'开':'关'),data.weekly?'light':'outline')}
      ${btn('ref-check',checking?'检查中…':'立即检查','outline',checking?'disabled':'')}</div>
      ${reportOpen?`<p>检查考试大纲、书目、真题目录和 StatCoach 发布版本。启用后，桌面版在距离上次检查满 7 天后首次启动时联网。发现变化只提示，题目和答案仍需单独核实。</p>${table||''}`:''}
    </div>`;
  }
  function sheet(entry){
    const {items}=entry, current=items[index];
    if(!current)return '';
    const n=items.filter(i=>i.last).length,bad=items.filter(wrong).length;
    const name=entry.kind==='online'?'章':'题';
    const line=items.map((i,j)=>action('item',esc(i.no),'refNo '+(index===j?'at ': '')+(i.last?wrong(i)?'bad':'good':''),j)).join('');
    const original=entry.access==='free';
    const answerLink=current.answerUrl && current.answerUrl!==current.url ? link(current.answerUrl,'核对解答'+(current.answerPage?' · p.'+current.answerPage:'')):'';
    const questionLink=original?link(current.url,entry.kind==='online'?'打开本章练习':'打开原题 · p.'+current.page,'refGo'):'';
    const task=entry.kind==='online'?'整章完成后按网页解析自评':original?'在浏览器查看原题，回到这里记录答案':'请先翻到原书对应题号';
    const choices=current.keyType==='number'?`<input id="refNumber" aria-label="填写数值" inputmode="decimal" maxlength="28" value="${esc(answer)}" placeholder="按原题精度输入数值">`:
      Array.from({length:current.options},(_,i)=>action('pick',i+1,answer===String(i+1)?'refPick picked':'refPick',i+1)).join('');
    const mark=current.auto?`<div class="refRow">${choices}
        ${btn('ref-grade','提交答案','primary',answer.trim()?'':'disabled')}</div>`:
      `<div class="refRow">${action('ok',icon('check',16)+'自评答对','primary')}${action('miss','自评答错','outline')}</div>`;
    const feedback=result?`<div class="refResult ${result.correct?'':'bad'}" role="status"><b>${current.auto?'':'自评'}${result.correct?'答对了':'待订正'}</b>${current.auto?`<span>你的答案 ${esc(answer)}　参考答案 ${esc(result.expected)}</span>`:''}
      ${action('retry','重做','text')}${index<items.length-1||n<items.length?action('next','下一'+name+icon('arrow',16),'primary'):''}</div>`:mark;
    return `<section class="refTask">
      <div class="refRow"><h3>第 ${esc(current.no)} ${name}</h3><span>${esc(current.topic)}</span>
        <small>${index+1} / ${items.length}</small></div>
      <div class="refRow refPrompt">${questionLink}<span>${task}</span>${answerLink}</div>
      ${feedback}
      <small>${current.auto?'本机答案核对 · 按原题编号或数值作答':'自评记录 · 对照原解答后标记'}${current.last?'　上次'+(current.last.correct?'答对':'答错')+' · 已练 '+current.last.count+' 次':''}</small>
    </section>
    <div class="refRow refSub"><b>答题卡</b><span>已练 ${n} / ${items.length}　答对 ${n-bad}</span>
       ${bad?action('wrong',`重练错${name} · ${bad}`,'text'):''}</div>
    <div class="refGrid">${line}</div>`;
  }
  function render(){
    const set=active(), group=list(),refs=group.filter(x=>!x.items.length);
    const tabs=Object.entries(stages).map(([id,name])=>action('stage',name,stage===id?'active':'',id)).join('');
    const row=x=>{
      const total=x.items.length,done=x.items.filter(i=>i.last).length;
      const tag=x.kind==='screen'?'界面示例':x.access==='reference'?(x.id.includes('preview')?'免费试读':'资料索引'):kinds[x.kind];
      const count=total?`${done} / ${total} ${x.kind==='online'?'章':'格'}`:'仅链接';
      return action('set',`<span><small>${tag}</small><small>${count}</small></span><b>${esc(x.title)}</b>${total?`<em class="${x.access}">${access[x.access]}</em>`:''}`,
        'refEntry '+(set.id===x.id?'chosen':''),x.id);
    };
    const books=refs.length?`<h3 class="refDivide">书目、试读与补充资料</h3>${refs.map(row).join('')}`:'';
    const label=set.access==='owned'?'查看原书':set.kind==='screen'?'作答示例':set.access==='reference'?'查看资料':'查看全文';
    return `<section class="refShelf">
      <div class="refTitle"><h1>真题与教材</h1><span>原题在官网或书中查看，练习计入每日打卡</span></div>
      <div class="refTabs">${tabs}</div>
      <div class="refLayout"><div class="card refList">${group.filter(x=>x.items.length).map(row).join('')}${books}</div>
      <div class="leftcol"><article class="card refPane">
        <div class="refRow refTags"><b>${set.access==='reference'?'资料索引':kinds[set.kind]}</b><span>${esc(set.issuer)}</span>${link(set.sourceUrl,'出处')}</div>
        <h2>${esc(set.title)}</h2><p>${esc(set.note)}</p>
        <div class="refRow refLinks">${link(set.url,label)}${set.access==='owned'&&set.answerUrl?link(set.answerUrl,'完整解答'):''}
        ${set.kind==='past'?link('https://www.toukei-kentei.jp/preparation/kakomon/','考方真题说明'):''}
        ${set.access==='owned'?group.filter(x=>x.id.includes('preview')&&x.id.endsWith(stage==='base'?'49823':'49763')&&set.kind==='past').map(x=>link(x.url,'出版社试读')).join(''):''}</div>
        ${sheet(set)}
        <details class="refInfo"><summary>来源核验记录 · ${esc(set.verifiedAt)}</summary>
          <p>${esc(set.issuer)} · ${esc(new URL(set.url).hostname)}</p>
          ${set.archive?`<p>历史答案表文件名　${esc(set.archive)}</p>`:''}
          <p>仅记录题号、页码与学习进度。原题、解答与勘误以考方及出版社提供的版本为准。</p>
        </details></article>${updates()}</div></div></section>`;
  }
  function restore(){const l=document.querySelector('.refList');if(l){l.scrollTop=position;l.scrollLeft=positionX;}}
  function input(el){
    answer=el.value;
    const button=document.querySelector('[data-action=ref-grade]');
    if(button)button.disabled=!answer.trim();
  }
  async function check(manual=false){
    if(checking)return;
    checking=true;
    if(manual){reportOpen=true;draw();}
    try{
      const {report}=await call('sourceCheck');
      if(data)data.report=report;
      const n=report.rows.filter(r=>r.status==='changed').length;
      if(n)toast(`有 ${n} 个来源更新，详见真题教材`);
      else if(manual)toast(report.rows.some(r=>r.status==='failed')?'部分来源读取失败，请查看详情':'来源检查完成');
    }finally{checking=false;draw();}
  }
  async function act(key,value){
    const entry=active(),items=entry.items;
    position=document.querySelector('.refList')?.scrollTop||0;
    positionX=document.querySelector('.refList')?.scrollLeft||0;
    switch(key){
      case 'stage':stage=value;position=0;positionX=0;select(active());break;
      case 'set':select(list().find(x=>x.id===value));break;
      case 'item':select(entry,Number(value));break;
      case 'retry':select(entry,index);break;
      case 'wrong':select(entry,items.findIndex(wrong));break;
      case 'next':select(entry,index+1<items.length?index+1:undefined);break;
      case 'pick':answer=value;break;
      case 'grade':case 'ok':case 'miss':
        if(result)return;
        result=await call('materialGrade',{id:entry.id,index,...(key==='grade'?{answer}:{self:key==='ok'})});
        await load(stage);return refresh();
      case 'report':reportOpen=!reportOpen;break;
      case 'weekly':
        data.weekly=(await call('weekly',{enabled:!data.weekly})).weekly;reportOpen=true;
        if(data.weekly&&!data.report)return check(true);
        break;
      case 'check':return check(true);
    }
    draw();
  }
  return {load,render,restore,act,input,check};
}
