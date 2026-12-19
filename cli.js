#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';

const help = `StatCoach · 统计刷题

运行 node cli.js 或双击 StatCoach.cmd 进入练习。
单次执行可用 node cli.js show、node cli.js B 或 StatCoach.cmd status。
交互模式可直接输入下面的命令，help 看帮助，quit 退出。

答题
  show                 显示当前题，刷新其他窗口的改动
  A / B / C / D        交卷并查看解析，也可输入 1 到 4
  hint / star          查看提示 / 收藏或取消收藏
  next                 按当前筛选换题
  wrong / stars / due  列出错题 / 收藏 / 到期题，含各考试
  open 题号            打开指定题重做
  review wrong         按模式练习并清除难度和知识点筛选
                       可选 wrong、star、due、mixed，mixed 恢复综合练习
  review new           只练没做过的题。review original 练独立题
  review variant       刷计算变式，similar 再来一道同组变式
  topics               列出当前考试的知识点和编号
  topic 编号或名称     练习指定知识点，topic all 取消限制
  level 0|1|2|3        不限 / 入门 / 标准 / 提高

真题与教材
  sources [阶段]       列出全部资料，或按 base、research、career、ml、extra 筛选
  source ID            查看来源、原文链接、作答方式和题号目录
  source ID 序号       查看单题和解答链接。序号从 1 开始，按目录顺序
  mark ID 序号 答案    自动判分题按原题填写选项编号或数值
  mark ID 序号 ok      自评题核对后记为答对，答错用 miss
  updates              立即联网检查考纲、公开资料与软件版本
  updates on|off       开启或关闭每周检查

计划
  stage base           切换考试并恢复该考试的练习
                       base 二级，research 准一级，career DS★，ml DS发展
  track research       设进阶方向，可选 research、career、ml
  lang zh|ja|both      题干显示中文 / 日文 / 双语
  goal 10              设置每日目标，可设 1 到 500 道不同的题
  status / history     查看进度 / 最近的打卡记录
  checkin              今天答过题即可手动打卡，达标自动打卡

AI 辅导
  models               查看可用入口、模型和额度
  use auto             选择 auto、codex、claude、gemini、ollama
  model claude opus    选入口和模型，model claude default 恢复默认
  ask 怎么判断独立性   就当前题追问，交卷前只给思路
  chat / generate      查看本题对话 / 生成一道同考点变式
  verify               交卷后请所选模型独立解题，核对答案

答题和复习可离线进行。ask、verify 和 generate 将题目发给所选模型。
如仅使用本机模型，请先执行 use ollama。`;

const modes = { mixed: '综合', wrong: '错题', star: '收藏', due: '到期复习', new:'只练新题', original:'独立题', variant:'计算变式' };
const levels = ['不限', '入门', '标准', '提高'];
const letters = 'ABCD';
const print = text => console.log(stripVTControlCharacters(String(text)).replace(/\r/g, ''));
const verb = word => word.trim().replace(/^\//, '').toLowerCase();
const wantsHelp = word => ['help', '--help', '-h', '?', '帮助'].includes(verb(word));
const isExit = word => ['q', 'quit', 'exit', '退出'].includes(verb(word));
const checked = day => day.checked ? '已打卡' : '未打卡';
const progress = v => `${v.today}   ${v.daily.count}/${v.prefs.goal} 题 · ${checked(v.daily)} · 连续 ${v.streak} 天`;
const route = prefs => prefs.route === 'auto' ? '自动调度' : prefs.route + ' · ' + (prefs.models[prefs.route] || '默认模型');

function showAnswer(v) {
  const { question: q, session: s } = v;
  print(`\n${q.ok ? '答对了' : '答错了'} · 你选了 ${letters[s.pick]}，正确答案为 ${letters[q.answer]}\n${q.why}`);
  const card = v.book.find(x => x.id === q.id);
  print(`${progress(v)}   下次复习 ${card.due}`);
}

function showQuestion(v) {
  const { prefs, question: q, session: s, tracks } = v;
  print(`\n${tracks[q.stage].name} · ${modes[s.mode]} · ${q.topic} · ${levels[q.level]}   ${q.star ? '★ ' : ''}${q.id}`);
  if (q.provider) print(`AI 变式 · ${q.provider} · ${q.model}，请核对推导`);
  else print(`自编${q.family?'计算变式':'独立题'} · 本门已练 ${v.stats[q.stage].done}/${v.stats[q.stage].total} 题`);
  if (prefs.lang !== 'zh') print(q.ja);
  if (prefs.lang !== 'ja') print(q.zh);
  q.choices.forEach((option, i) => {
    if(q.family==='ml-s22'&&/^[ABCD]$/.test(option))option=(prefs.lang==='ja'?'クラス ':'类别 ')+option;
    const split=option.split(/\s+／\s+/);
    const visible=split.length===2 && prefs.lang!=='both' ? split[prefs.lang==='ja'?0:1] : option;
    print(`  ${letters[i]}. ${visible}`);
  });
  if (s.pick !== undefined) showAnswer(v);
  else if (q.hint) print('提示 · ' + q.hint);
}

function status(v) {
  const { prefs, tracks, stats, session } = v;
  print(progress(v) + ` · 累计打卡 ${v.checkins} 天`);
  print(`今天作答 ${v.daily.attempts} 次，答对 ${v.daily.hits} 次。进阶目标为 ${tracks[prefs.track].name}。`);
  for (const [stage, info] of Object.entries(stats)) {
    print(`${prefs.stage === stage ? '→' : ' '} ${stage} · ${tracks[stage].name}   已做 ${info.done}/${info.total} · 上次答对 ${info.correct} 题 · 待复习 ${info.due} 题`);
  }
  print(`${modes[session.mode]} · ${session.topic || '全部知识点'} · 难度${levels[session.level]} · ${prefs.lang} · ${route(prefs)}`);
}

function listBook(v, mode) {
  const list = v.book.filter(c => mode === 'due' ? c.due <= v.today : c[mode]);
  print(`${modes[mode]} · 共 ${list.length} 题`);
  for (const c of list.sort((a, b) => (b.at || 0) - (a.at || 0))) {
    const text = v.prefs.lang === 'ja' ? c.ja : c.zh;
    print(`  ${c.id} · ${v.tracks[c.stage].name} · ${c.topic}   ${text.replace(/\s+/g, ' ')}`);
  }
  if (list.length) print(`输入 open 题号 重做，或输入 review ${mode} 练习当前考试的${modes[mode]}题。`);
}

function listModels({ pools, catalog, next }, prefs) {
  const states = { ready: '可用', auth: '请登录', unknown: '额度未知', missing: '未安装', empty: '暂无本地模型', ok: '可用' };
  print(`当前使用 ${route(prefs)}。自动调度优先使用 ${next || '（暂无可用入口）'}。`);
  for (const p of pools) {
    const quota = p.windows.map(w => `${w.label === 'weekly' ? '本周' : w.label} 剩余 ${Math.round(w.remaining * 100)}%`);
    const state = p.id === 'ollama' && p.status === 'missing' ? '请启动 Ollama' : states[p.status];
    print(`${p.name} · ${p.cli} · ${prefs.models[p.id] || p.model} · ${quota.join('，') || state || p.status}`);
    if (catalog[p.id]?.length) print('  ' + catalog[p.id].join('  '));
  }
}

const materialKinds = { past: '历年真题', sample: '官方样题', book: '教材与配套资料', screen:'作答界面示例', online:'在线教材' };
const checkDate = value => new Date(value).toLocaleString('zh-CN', { hour12: false });

function listSources({ catalog, weekly, report }, stage, tracks) {
  const list = catalog.filter(entry => !stage || entry.stage === stage);
  print(`资料共 ${list.length} 份 · 每周检查${weekly ? '已开启' : '已关闭'}` +
    (report?.checkedAt ? ' · 上次检查 ' + checkDate(report.checkedAt) : ''));
  for (const entry of list) {
    const count = entry.items.length;
    const done = entry.items.filter(item => item.last).length;
    const label = materialKinds[entry.kind] || entry.kind;
    print(`  ${entry.id} · ${tracks[entry.stage]?.name || entry.stage} · ${label} · ${entry.title}` +
      (count ? ` · 已做 ${done}/${count}` : ' · 仅链接'));
  }
  if (list.length) print(`输入 source ${list[0].id} 查看第一份资料，updates 立即检查更新。`);
}

function sourceItem(item, index) {
  const method = item.auto ? (item.keyType === 'number' ? '填写数值' : '填写原题选项编号') : '核对后自评';
  const last = item.last ? (item.last.correct ? ' · 上次答对' : ' · 上次答错') : '';
  return `[${index + 1}] 原题 ${item.no} · ${item.topic} · ${method}${last}`;
}

function showSource(entry, index) {
  const item = entry.items[index];
  if(entry.archive)print('答案表存档名称  '+entry.archive);
  print(`${entry.title} · ${entry.issuer}\n${entry.note}\n来源  ${entry.sourceUrl}`);
  if (item) print(sourceItem(item, index));
  print(`${item ? '题目' : '资料'}  ${item?.url || entry.url}`);
  print('解答  ' + (item?.answerUrl || entry.answerUrl || '未提供单独链接，请查原资料。'));
  if (!entry.items.length) return print('此资料仅提供阅读入口，暂无可登记的题目。');
  if (item) {
    const command = `mark ${entry.id} ${index + 1}`;
    return print(item.auto
      ? `输入 ${command} ${item.keyType === 'number' ? '数值' : '选项编号'} 提交。`
      : `对照解答，自评答对输入 ${command} ok，答错输入 ${command} miss。`);
  }
  print('方括号内为命令所用序号，原题号供对照。');
  entry.items.forEach((row, i) => print('  ' + sourceItem(row, i)));
  print(`输入 source ${entry.id} 1 查看第一题链接与提交方式。`);
}

function showUpdates({ checkedAt, rows }) {
  const labels = { baseline: '首次记录', same: '未变化', changed: '有变化', failed: '检查失败' };
  print('检查时间 ' + checkDate(checkedAt));
  for (const row of rows) {
    print(`${labels[row.status] || row.status} · ${row.title}${row.note ? ' · ' + row.note : ''}\n  ${row.url}`);
  }
}

function requireInput(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { publicMessage: message });
}

function report(error) {
  const fallback = error.code === 'ENOENT' || error.code === 'ERR_MODULE_NOT_FOUND'
    ? '未找到程序文件或题库，请检查 src 和 public 目录。'
    : '暂时无法完成操作，请重新显示当前题后再试。';
  console.error(stripVTControlCharacters(error.publicMessage || fallback));
}

async function main(args) {
  // Help works before the question files are installed.
  if (args.length && wantsHelp(args[0])) return print(help);
  if (args.length && isExit(args[0])) return;
  const { service } = await import('./src/service.js');
  const app = service();
  let v = await app('boot');
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !args.length;
  let pending;
  async function update(path, data) {
    v = await app(path, data, pending?.signal);
    return v;
  }

  async function run([word, ...params]) {
    const cmd = verb(word);
    const text = params.join(' ').trim();
    const option = text.toLowerCase();
    const token = v.session.token;
    if (wantsHelp(cmd)) return print(help);
    if (cmd === 'sources') {
      requireInput(!option || option==='extra' || Object.hasOwn(v.tracks, option), '阶段可选 base、research、career、ml 或 extra。');
      return listSources(await app('materials'), option, v.tracks);
    }
    if (cmd === 'source' || cmd === 'mark') {
      const [id, num, answer] = params;
      const marking = cmd === 'mark';
      if (marking) requireInput(params.length === 3 && answer.trim(), '用法为 mark ID 序号 答案，自评时用 ok 或 miss。');
      else requireInput(id && params.length <= 2, '用法为 source ID 或 source ID 序号。输入 sources 查看 ID。');
      const { catalog } = await app('materials');
      const entry = catalog.find(row => row.id === id);
      requireInput(entry, '未找到该资料，输入 sources 查看 ID。');
      if (num === undefined) return showSource(entry);
      requireInput(entry.items.length, '该资料仅提供阅读入口，暂无可登记的题目。');
      const index = Number(num) - 1;
      requireInput(/^\d+$/.test(num) && index >= 0 && index < entry.items.length,
        `请输入 1 到 ${entry.items.length} 的目录序号。输入 source ${id} 查看目录。`);
      if (!marking) return showSource(entry, index);
      const item = entry.items[index];
      const flag = answer.toLowerCase();
      const self = flag === 'ok' || flag === 'miss';
      requireInput(item.auto ? !self : self, item.auto
        ? '本题支持自动判分，请填写原题答案。'
        : '请先对照解答，输入 ok 标记答对，或 miss 标记答错。');
      const data = self ? { self: flag === 'ok' } : { answer: answer.trim() };
      const result = await app('materialGrade', { id, index, ...data });
      await update('boot');
      print(`${id} [${index + 1}] 原题 ${item.no} · ${self ? '自评' : ''}${result.correct ? '答对' : '答错'}` +
        (result.expected != null ? ' · 参考答案 ' + result.expected : ''));
      const link = item.answerUrl || entry.answerUrl;
      if (link) print('解答  ' + link);
      return;
    }
    if (cmd === 'updates') {
      if (option) {
        requireInput(['on', 'off'].includes(option), '输入 updates 立即检查，或用 updates on / updates off 设置每周检查。');
        await app('weekly', { enabled: option === 'on' });
        return print('每周检查已' + (option === 'on' ? '开启' : '关闭') + '。');
      }
      if (interactive) print('正在联网检查，按 Ctrl+C 取消。');
      pending = new AbortController();
      try {
        const result = await app('sourceCheck', {}, pending.signal);
        return showUpdates(result.report);
      } finally { pending = undefined; }
    }
    if (['show', 'boot', 'refresh', '题目'].includes(cmd)) return showQuestion(await update('boot'));
    if (/^[a-d1-4]$/.test(cmd) || ['answer', 'grade'].includes(cmd)) {
      const choice = cmd.length === 1 ? cmd + text : option;
      requireInput(/^[a-d1-4]$/.test(choice), '请只输入一个选项 A、B、C 或 D。');
      const pick = 'abcd1234'.indexOf(choice) % 4;
      return showAnswer(await update('grade', { token, pick }));
    }
    if (cmd === 'hint') return print('提示 · ' + (await update('hint', { token })).question.hint);
    if (cmd === 'star') {
      const q = (await update('star', { token })).question;
      return print((q.star ? '已收藏 ' : '已取消收藏 ') + q.id);
    }
    if (cmd === 'status' || cmd === 'stats') return status(await update('boot'));
    if (cmd === 'checkin') return print(progress(await update('checkin')));
    if (cmd === 'history') {
      await update('boot');
      print(`累计打卡 ${v.checkins} 天 · 连续 ${v.streak} 天 · 最近 14 个练习日`);
      const dates = Object.keys(v.days).sort().reverse().slice(0, 14);
      if (!dates.length) return print('暂无记录，完成第一道题后再查看。');
      for (const date of dates) {
        const d = v.days[date];
        print(`${date}   ${d.count} 题 · ${d.attempts} 次作答，答对 ${d.hits} 次 · ${checked(d)}`);
      }
      return;
    }
    if (['wrong', 'stars', 'due'].includes(cmd)) return listBook(await update('boot'), cmd === 'stars' ? 'star' : cmd);
    if (cmd === 'open') {
      requireInput(text, '请输入 open 题号。');
      const stage = Object.keys(v.tracks).find(id=>text.startsWith(id+'-')) || v.prefs.stage;
      return showQuestion(await update('move', { id: text, stage, mode: 'mixed' }));
    }
    if (cmd === 'review' || cmd === 'mode' || cmd === 'mixed') {
      const mode = cmd === 'mixed' ? 'mixed' : option || 'wrong';
      requireInput(Object.hasOwn(modes, mode), '可选 mixed、new、original、variant、wrong、star 或 due。');
      return showQuestion(await update('move', { mode, topic: '', level: 0 }));
    }
    if (cmd === 'next' || cmd === 'n') return showQuestion(await update('move', {}));
    if (cmd === 'similar') return showQuestion(await update('move', {same:true}));
    if (cmd === 'level') {
      requireInput(/^[0-3]$/.test(text), '输入 level 0 取消限制，或 level 1、2、3 选难度。');
      return showQuestion(await update('move', { level: Number(text) }));
    }
    if (cmd === 'topic' || cmd === 'topics') {
      const topics = Object.entries(v.stats[v.prefs.stage].topics);
      if (cmd === 'topics' || !text) {
        topics.forEach(([name, t], i) => print(`  ${i + 1}. ${name}   已做 ${t.done}/${t.total}`));
        return print('输入 topic 编号 进行专项练习，topic all 取消限制。');
      }
      const topic = option === 'all' ? '' : (/^\d+$/.test(text) ? topics[Number(text) - 1]?.[0] : text);
      requireInput(topic !== undefined, '知识点编号无效。输入 topics 查看编号。');
      return showQuestion(await update('move', { topic }));
    }
    if (cmd === 'goal') {
      requireInput(/^\d+$/.test(text), '请输入 goal 和每日题数，例如 goal 10。');
      return print(progress(await update('settings', { goal: Number(text) })));
    }
    if (['stage', 'track', 'lang'].includes(cmd)) {
      const allowed = { stage: Object.keys(v.tracks), track: Object.keys(v.tracks).filter(t => t !== 'base'), lang: ['zh', 'ja', 'both'] };
      requireInput(allowed[cmd].includes(option), `${cmd} 可选 ${allowed[cmd].join('、')}。`);
      await update('settings', { [cmd]: option });
      if (cmd === 'track') print('进阶目标 · ' + v.tracks[v.prefs.track].name);
      return showQuestion(v);
    }
    if (cmd === 'models' || cmd === 'quota') {
      await update('boot');
      return listModels(await app('models', { refresh: true }), v.prefs);
    }
    if (cmd === 'model') {
      const id = params[0]?.toLowerCase();
      requireInput(params.length === 2 && ['claude', 'codex', 'gemini', 'ollama'].includes(id), '例如 model claude opus，恢复默认用 model claude default。');
      // Merge only the selected provider into the latest shared preferences.
      const models = { ...(await update('boot')).prefs.models };
      if (params[1] === 'default') delete models[id];
      else models[id] = params[1];
      await update('settings', { models, route: id });
      return print('已选择 ' + route(v.prefs));
    }
    if (cmd === 'use' || cmd === 'route') {
      await update('settings', { route: option });
      return print('已选择 ' + route(v.prefs));
    }
    if (cmd === 'chat') {
      if (!v.chat.length) return print('本题暂无对话。输入 ask 和你的问题即可追问。');
      for (const row of v.chat) print(`你 · ${row.text}\n${row.provider} · ${row.reply}`);
      return;
    }
    if (['ask','tutor','generate','verify'].includes(cmd)) {
      const generate = cmd === 'generate';
      const single=generate||cmd==='verify';
      requireInput(single ? !text : text, single ? '请直接输入 '+cmd+'。' : '请在 ask 后输入你的问题。');
      if (interactive) print(`正在请求 ${route(v.prefs)}，按 Ctrl+C 取消。`);
      pending = new AbortController();
      try { await update(single ? cmd : 'tutor', { token, text }); }
      finally { pending = undefined; }
      for (const skip of v.ai?.skipped || []) print(`跳过 ${skip.id} · ${skip.reason}`);
      if (generate) return showQuestion(v);
      const reply = v.chat.at(-1);
      return print(`${reply.provider} · ${reply.model}\n${reply.reply}`);
    }
    requireInput(false, '没有这条命令。输入 help 查看用法。');
  }

  if (args.length) return run(args);
  if (interactive) {
    print('StatCoach · 统计刷题   ' + progress(v));
    print('输入 A 到 D 交卷，hint 看提示，next 换题，help 查看命令，quit 退出。');
    showQuestion(v);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!interactive, crlfDelay: Infinity });
  rl.on('SIGINT', () => pending ? pending.abort() : rl.close());
  const prompt = () => {
    if (!interactive) return;
    rl.setPrompt(v.session.pick === undefined ? '\n请选择 › ' : '\n回车继续 › ');
    rl.prompt();
  };
  try {
    prompt();
    for await (const raw of rl) {
      const line = raw.trim() || (interactive && v.session.pick !== undefined ? 'next' : '');
      if (line) {
        const parts = line.split(/\s+/);
        if (isExit(parts[0])) break;
        try { await run(parts); }
        catch (error) { report(error); if (!interactive) process.exitCode = 1; }
      }
      prompt();
    }
  } finally { rl.close(); }
}

main(process.argv.slice(2)).catch(error => { report(error); process.exitCode = 1; });
