import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { service } from '../src/service.js';
import { store } from '../src/store.js';
import { bank } from '../src/practice.js';
import { CoachError } from '../src/providers.js';

const counts = { base: 300, research: 300, career: 300, ml: 300 };
const invalid = { code: 'invalid' };
const mockAI = { provider: 'ollama', model: 'mock:1', skipped: [] };
const blocked = () => assert.fail('Test attempted an unexpected model or catalog call');

// Each service instance talks only to a new test directory and the injected stubs.
function fixture(t, { ask = blocked, status = blocked, load = blocked } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'statcoach-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  let date = '2027-12-31';
  const open = () => service({ db: store(dir), now: () => date, coach: { ask, status }, load });
  return { app: open(), open, on: day => { date = day; } };
}

const original = view => bank.find(q => q.id === view.question.id);
const submit = (app, view, pick = original(view).answer) =>
  app('grade', { token: view.session.token, pick });
const card = view => view.book.find(c => c.id === view.question.id);

test('offline banks have unique bilingual questions, four choices, hints and solutions', () => {
  assert.equal(bank.length, 1200);
  for (const key of ['id', 'ja', 'zh']) {
    assert.equal(new Set(bank.map(q => q[key].normalize('NFKC').trim())).size, bank.length, key);
  }
  for (const [stage, count] of Object.entries(counts)) {
    const list = bank.filter(q => q.stage === stage);
    assert.equal(list.length, count);
    assert.equal(list.filter(q=>!q.family).length,75);
    const families=Object.groupBy(list.filter(q=>q.family),q=>q.family);
    assert.equal(Object.keys(families).length,25);
    for(const group of Object.values(families))assert.equal(group.length,9);
    assert.deepEqual(new Set(list.map(q => q.level)), new Set([1, 2, 3]));
    assert.deepEqual(new Set(list.map(q => q.answer)), new Set([0, 1, 2, 3]));
    for (const q of list) {
      assert.match(q.id, new RegExp('^' + stage + '-[0-9]+$'));
      assert.equal(q.choices.length, 4, q.id);
      assert.equal(new Set(q.choices.map(v => v.normalize('NFKC').trim())).size, 4, q.id);
      for (const s of [q.ja, q.zh, q.topic, q.hint, q.why, ...q.choices])
        assert.ok(typeof s === 'string' && s.trim(), q.id);
    }
  }
});

test('new mode introduces each independent item and each formula before recycling a family', async t => {
  const { app }=fixture(t);
  const seen=new Set();
  for(let i=0;i<100;i++){
    const v=await app('move',{mode:'new'});
    const type=v.question.family||v.question.id;
    assert.equal(seen.has(type),false,type);
    seen.add(type);
    await submit(app,v);
  }
  const next=await app('move',{mode:'new'});
  assert.ok(next.question.family);
  assert.ok(!card(next)?.n);
});

test('original and variant filters, same-group drills and consecutive rotation',async t=>{
  const {app}=fixture(t);
  for(const stage of Object.keys(counts)){
    const first=await app('move',{stage,mode:'original'});
    assert.ok(!first.question.family);
    assert.equal(first.stats[stage].originals,75);
    assert.equal(first.stats[stage].variants,225);
    await assert.rejects(app('move',{same:true}),invalid);
    const q=await app('move',{mode:'variant'});
    assert.ok(q.question.family);
    await submit(app,q);
    const twin=await app('move',{same:true});
    assert.equal(twin.question.family,q.question.family);
    assert.notEqual(twin.question.id,q.question.id);
    const varied=await app('move');
    assert.notEqual(varied.question.family,twin.question.family);
  }
});

test('each stage retains its own attempt, topic, difficulty and progress across restarts', async t => {
  const { app, open } = fixture(t);
  const first = await app('boot');
  assert.equal(first.prefs.stage, 'base');
  assert.equal(first.prefs.goal, 10);
  assert.equal(first.prefs.route, 'auto');
  const tokens = {};
  for (const [stage, count] of Object.entries(counts)) {
    const { topic, level } = bank.find(q => q.stage === stage && q.level === 2);
    const v = await app('move', { stage, topic, level });
    assert.equal(v.question.stage, stage);
    assert.equal(v.question.topic, topic);
    assert.equal(v.question.level, level);
    assert.equal(v.stats[stage].total, count);
    tokens[stage] = v.session.token;
    const result = await submit(app, v);
    assert.equal(result.stats[stage].done, 1);
    assert.equal(result.stats[stage].topics[topic].correct, 1);
  }
  const fresh = open();
  for (const [stage, token] of Object.entries(tokens)) {
    const v = await fresh('settings', { stage });
    assert.equal(v.session.token, token);
    assert.equal(v.question.ok, true);
    assert.equal(v.daily.count, 4);
  }
});

test('hints hide solutions, submissions are one-shot and stale windows cannot change a new card', async t => {
  const { app, open } = fixture(t);
  const v = await app('boot');
  const token = v.session.token;
  assert.equal(v.question.hint, undefined);
  const hint = await app('hint', { token });
  assert.equal(hint.question.hint, original(v).hint);
  assert.equal(hint.question.answer, undefined);
  assert.equal(hint.question.why, undefined);
  await assert.rejects(submit(app, v, 4), invalid);
  const result = await submit(app, v);
  assert.equal(result.question.why, original(v).why);
  assert.equal(result.question.answer, original(v).answer);
  const second = open();
  assert.deepEqual(await second('boot'), result);
  await assert.rejects(submit(second, v), invalid);
  const next = await second('move');
  assert.notEqual(next.question.id, v.question.id);
  for (const action of ['grade', 'hint', 'star', 'tutor', 'generate']) {
    await assert.rejects(app(action, { token, pick: 0, text: '提示' }), invalid);
  }
  assert.deepEqual(await app('boot'), next);
});

test('daily goals count distinct cards across stages, preserving attempt totals and streaks', async t => {
  const { app, on } = fixture(t);
  await assert.rejects(app('checkin'), invalid);
  const first = await app('settings', { goal: 2 });
  const id = first.question.id;
  await submit(app, first);
  const retry = await submit(app, await app('move', { id }));
  assert.deepEqual(retry.daily, { count: 1, hits: 2, attempts: 2, checked: false });
  const done = await submit(app, await app('settings', { stage: 'ml' }));
  assert.equal(done.daily.checked, true);
  assert.equal(done.streak, 1);
  assert.equal((await app('checkin')).checkins, 1);
  on('2028-01-01');
  const morning = await app('boot');
  assert.equal(morning.streak, 1);
  assert.equal(morning.daily.count, 0);
  await assert.rejects(app('checkin'), invalid);
  const today = await submit(app, await app('move', { stage: 'base', id }));
  assert.equal(today.daily.count, 1);
  assert.equal(today.daily.checked, false);
  const manual = await app('checkin');
  assert.equal(manual.streak, 2);
  assert.equal(manual.checkins, 2);
  assert.deepEqual(manual.days['2027-12-31'], done.daily);
  on('2028-01-03');
  assert.equal((await app('boot')).streak, 0);
  await submit(app, await app('move', { id }));
  const lowered = await app('settings', { goal: 1 });
  assert.equal(lowered.streak, 1);
  assert.equal(lowered.checkins, 3);
  assert.equal((await app('settings', { goal: 20 })).daily.checked, true);
});

test('wrong answers become due immediately, correction clears wrong status but keeps the star', async t => {
  const { app, open } = fixture(t);
  const v = await app('boot');
  const starred = await app('star', { token: v.session.token });
  assert.equal(starred.question.star, true);
  assert.equal(starred.daily.count, 0);
  const failed = await submit(app, v, (original(v).answer + 1) % 4);
  assert.equal(failed.question.ok, false);
  assert.equal(card(failed).due, failed.today);
  assert.equal(failed.stats.base.due, 1);
  const next = open();
  for (const mode of ['star', 'due', 'wrong']) {
    const retry = await next('move', { mode });
    assert.equal(retry.question.id, v.question.id);
    assert.equal(retry.question.answer, undefined);
  }
  const fixed = await submit(next, await next('boot'));
  assert.equal(card(fixed).wrong, false);
  assert.equal(card(fixed).star, true);
  assert.equal(card(fixed).due, '2028-01-01');
  assert.deepEqual(fixed.daily, { count: 1, hits: 1, attempts: 2, checked: false });
  for (const mode of ['due', 'wrong']) await assert.rejects(next('move', { mode }), invalid);
  const saved = await next('move', { mode: 'star' });
  await next('star', { token: saved.session.token });
  await assert.rejects(next('move', { mode: 'star' }), invalid);
});

test('review intervals are 1, 3, 7, 14, 30, 60 and 90 days, with no extra step for same-day retries', async t => {
  const { app, on } = fixture(t);
  on('2028-02-28');
  const first = await app('boot');
  const id = first.question.id;
  await submit(app, first);
  let v = await submit(app, await app('move', { id }));
  for (const due of ['2028-02-29', '2028-03-03', '2028-03-10', '2028-03-24',
    '2028-04-23', '2028-06-22', '2028-09-20', '2028-12-19']) {
    assert.equal(card(v).due, due);
    assert.equal(v.stats.base.due, 0);
    on(due);
    const next = await app('move', { mode: 'due' });
    assert.equal(next.stats.base.due, 1);
    assert.equal(next.question.id, id);
    v = await submit(app, next);
  }
  const missed = await submit(app, await app('move', { id }), (original(v).answer + 1) % 4);
  assert.equal(card(missed).run, 0);
  assert.equal(card(missed).due, missed.today);
});

test('settings survive reopening, reject invalid changes atomically and respect track selection', async t => {
  const { app, open } = fixture(t);
  const settings = { track: 'career', route: 'ollama', goal: 15, lang: 'ja',
    models: { ollama: 'mock:1', gemini: 'gemini-mock', claude: 'sonnet', codex: 'mock' } };
  const v = await app('settings', settings);
  assert.deepEqual(v.prefs, { stage: 'base', ...settings });
  for (const bad of [{ goal: 0 }, { goal: 501 }, { goal: 1.5 }, { stage: 'unknown' },
    { track: 'base' }, { route: 'other' }, { lang: 'en' }, { models: { fake: 'foo' } },
    { goal: 1, models: { codex: '--not-a-model' } }]) {
    await assert.rejects(app('settings', bad), invalid);
  }
  const fresh = open();
  assert.deepEqual((await fresh('boot')).prefs, v.prefs);
  await fresh('settings', { stage: 'research' });
  assert.equal((await fresh('settings', { track: 'ml' })).question.stage, 'ml');
});

test('model picker reuses cached metadata until a refresh', async t => {
  const calls = [];
  let loads = 0;
  const { app } = fixture(t, {
    status: async refresh => { calls.push(refresh); return { pools: [] }; },
    load: async () => ({ revision: ++loads }),
  });
  const [a, b] = await Promise.all([app('models'), app('models')]);
  assert.deepEqual(a, b);
  assert.equal((await app('models')).catalog.revision, 1);
  assert.equal((await app('models', { refresh: true })).catalog.revision, 2);
  assert.deepEqual(calls, [false, true]);
});

test('tutor receives the chosen model, with answers only after grading and context isolated by card', async t => {
  const calls = [];
  const { app, open } = fixture(t, { ask: async req => {
    calls.push(req);
    return { ...mockAI, reply: '提示 ' + calls.length };
  } });
  const v = await app('settings', { route: 'ollama', models: { ollama: 'mock:1' } });
  const token = v.session.token;
  await assert.rejects(app('tutor', { token, text: ' ' }), invalid);
  await app('tutor', { token, text: '  怎么入手？  ' });
  const before = calls[0];
  assert.equal(before.route, 'ollama');
  assert.equal(before.models.ollama, 'mock:1');
  assert.equal(before.answered, false);
  assert.equal(before.question.answer, undefined);
  assert.equal(before.question.why, undefined);
  const pick = (original(v).answer + 1) % 4;
  await submit(app, v, pick);
  const after = await app('tutor', { token, text: '哪里错了？' });
  assert.equal(calls[1].question.answer, 'ABCD'[original(v).answer]);
  assert.equal(calls[1].question.student, 'ABCD'[pick]);
  assert.deepEqual(calls[1].messages, [{ text: '怎么入手？', reply: '提示 1' }]);
  assert.deepEqual((await open()('boot')).chat, after.chat);
  const other = await app('move');
  assert.notEqual(other.question.id, v.question.id);
  assert.deepEqual(other.chat, []);
  await app('tutor', { token: other.session.token, text: '解释术语' });
  assert.deepEqual(calls[2].messages, []);
  const retry = await app('move', { id: v.question.id });
  assert.deepEqual(retry.chat, []);
  await app('tutor', { token: retry.session.token, text: '再提示一下' });
  assert.deepEqual(calls[3].messages, []);
});

test('generated questions inherit the current topic, persist and cannot be inserted twice', async t => {
  const sample = { ja: '2 と 6 の平均は？', zh: '2 和 6 的均值为多少？',
    choices: ['2', '3', '4', '8'], answer: 2, hint: '从总和入手。', why: '(2+6)÷2=4。' };
  const { app, open } = fixture(t, { ask: async req => {
    assert.equal(req.mode, 'generate');
    assert.ok(req.avoid.includes(req.question.ja));
    return { ...sample, ...mockAI };
  } });
  const before = await app('boot');
  const result = await app('generate', { token: before.session.token });
  assert.match(result.question.id, /^base-ai-/);
  assert.equal(result.question.topic, before.question.topic);
  assert.equal(result.question.level, before.question.level);
  assert.equal(result.question.answer, undefined);
  assert.equal(result.stats.base.total, counts.base + 1);
  assert.equal(result.daily.count, 0);
  assert.deepEqual(result.ai, mockAI);
  const fresh = open();
  await assert.rejects(fresh('generate', { token: result.session.token }), invalid);
  const reopened = await fresh('boot');
  assert.deepEqual(reopened.question, result.question);
  assert.equal((await submit(fresh, reopened, sample.answer)).question.ok, true);
});

test('model failure, cancellation and a delayed response cannot change an unrelated attempt', async t => {
  let respond = async () => { throw new CoachError('network', '模拟离线'); };
  const { app } = fixture(t, { ask: () => respond() });
  const v = await app('boot');
  const data = { token: v.session.token, text: '提示' };
  for (const mode of ['generate', 'tutor']) {
    await assert.rejects(app(mode, data), { code: 'network' });
  }
  respond = async () => ({ ...mockAI, reply: '不应保存' });
  await assert.rejects(app('tutor', data, AbortSignal.abort()), { code: 'aborted' });
  assert.deepEqual(await app('boot'), v);
  let resolve;
  respond = () => new Promise(done => { resolve = done; });
  const pending = app('tutor', data);
  const next = await app('move');
  resolve({ ...mockAI, reply: '迟到的回复' });
  await assert.rejects(pending, invalid);
  assert.deepEqual(await app('boot'), next);
  const waiting = app('tutor', { token: next.session.token, text: '给个提示' });
  const graded = await submit(app, next);
  resolve({ ...mockAI, reply: '交卷前请求的提示' });
  await assert.rejects(waiting, invalid);
  assert.deepEqual(await app('boot'), graded);
});
