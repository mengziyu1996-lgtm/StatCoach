import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSources } from '../src/source-check.js';

const root = 'https://www.toukei-kentei.jp';
const outline = '<tr><th>出題範囲</th><td><a href="/grade_range/a.pdf">出題範囲表</a>（2026年12月31日まで）</td></tr>' +
  '<tr><th>バージョン</th><td><span>２０２５０１版</span></td></tr>';
const cases = new Map([
  [root + '/grade/grade2/', '<h1>統計検定２級</h1>' + outline],
  [root + '/grade/grade_pre-1', '<h1>統計検定　準１級</h1>' + outline +
    '<a href="/grade_range/b.pdf">新しい出題範囲</a>'],
  ['https://www.datascientist.or.jp/dscertification/what/', '<h1>データサイエンティスト検定</h1>' +
    '<b>スキルチェックリスト ver.6</b>模擬問題です。（2026年6月更新）' +
    '<a href="/common/docs/practice_v2.pdf">模擬問題</a><a href="rules.pdf">受験規約</a>'],
  [root + '/grade/ds_advanced/', '<h1>統計検定 DS発展</h1>' + outline +
    '<a href="sample.pdf">サンプル問題</a><a href="sample-answer.pdf">解答</a>'],
  [root + '/preparation/books/', '<h1>公式テキスト・問題集</h1><div class="ttl">統計検定２級 対応</div>' +
    '<div class="info">定価:3,300円<br>ISBN:978-4-489-02429-0 C3040</div><a href="/errata.pdf">正誤表</a>'],
  [root + '/preparation/kakomon/', '<h1>過去問題</h1><a href="/past/exam.pdf">試験問題</a>' +
    '<a href="/past/answer.pdf">解答</a>'],
  ['https://api.github.com/repos/mengziyu1996-lgtm/StatCoach/releases/latest',
    JSON.stringify({ tag_name: 'v1.0.0', body: 'Release notes' })],
]);
const urls = [...cases.keys()];
const mock = (rewrite = html => html) => async url => new Response(rewrite(cases.get(url), urls.indexOf(url)));
const initial = () => checkSources({ request: mock() });

test('reads only seven fixed endpoints, without credentials, redirects, PDF or installer requests', async () => {
  const calls = [];
  const result = await checkSources({ request: async (url, options) => {
    calls.push({ url, options });
    return new Response(cases.get(url));
  } });
  assert.equal(result.checkedAt, new Date(result.checkedAt).toISOString());
  assert.deepEqual(calls.map(x => x.url).sort(), [...urls].sort());
  for (const { options } of calls) {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.ok(options.signal instanceof AbortSignal);
    const headers = new Headers(options.headers);
    assert.ok(!headers.has('Cookie') && !headers.has('Authorization'));
  }
  const { rows } = result;
  assert.equal(rows.length, 7);
  assert.ok(rows.every(r => r.status === 'baseline' && /^[0-9a-f]{64}$/.test(r.digest)));
  assert.deepEqual(rows.map(r => r.links), [1, 2, 1, 3, 1, 2, undefined]);
  assert.match(rows[2].note, /v6.*2026年6月/);
  assert.match(rows[4].note, /1 个 ISBN/);
  assert.match(rows[6].note, /v1\.0\.0/);
});

test('tracking parameters, fragments, duplicate links, menus, prices and unrelated prose are ignored', async () => {
  const previous = await initial();
  previous.rows.reverse();
  const updated = await checkSources({ previous, request: mock((text, i) => {
    if (i === 6) return JSON.stringify({ tag_name: 'v1.0.0', body: 'Edited release notes', assets: [] });
    return '<nav><a href="other_grade.pdf">試験問題</a></nav><main>' +
      '<script>const data = "バージョン202612版";</script><!--<a href="/past/c.pdf">問題</a>-->' +
      '<a href="https://wrong.test/past/fake.pdf">サンプル問題</a>' +
      text.replace('/grade_range/a.pdf', root + '/grade_range/a.pdf?utm_source=x&amp;utm_medium=y#page=3')
        .replace('/past/exam.pdf', '/past/exam.pdf#page=2')
        .replace('rules.pdf', 'other-rules.pdf').replace('3,300', '3,900')
        .replace('978-4-489-02429-0', '9784489024290')
        .replace('２０２５０１版', '202501版') +
      (i === 5 ? "<a href='/past/answer.pdf'>解答</a>" : '') + '</main>';
  }) });
  assert.deepEqual(updated.rows.map(r => r.status), Array(7).fill('same'));
});

test('each source recognizes a substantive change and a second check accepts the new baseline', async () => {
  const previous = await initial();
  const replacements = [
    ['２０２５０１版', '202704版'], ['2026年12月31日', '2027年3月31日'],
    ['ver.6', 'ver.7'], ['sample-answer.pdf', 'sample-answer.pdf?version=2'],
    ['02429-0', '02448-1'], ['exam.pdf', 'new-exam.pdf'], ['v1.0.0', 'v1.1.0'],
  ];
  const request = mock((text, i) => text.replace(...replacements[i]));
  const fresh = await checkSources({ previous, request });
  assert.deepEqual(fresh.rows.map(r => r.status), Array(7).fill('changed'));
  const repeated = await checkSources({ previous: fresh, request });
  assert.ok(repeated.rows.every(r => r.status === 'same'));
  const also = await checkSources({ previous, request: mock(text => text
    .replace('２級 対応', '２級 改訂').replace('2026年6月更新', '2026年9月更新')) });
  assert.deepEqual(also.rows.filter(r => r.status === 'changed').map(r => r.url), [urls[2], urls[4]]);
});

test('missing data, HTTP errors, network errors and invalid release metadata preserve the last good digest', async () => {
  const previous = await initial();
  const unavailable = async url => {
    switch (urls.indexOf(url)) {
      case 0: return new Response('temporarily unavailable', { status: 503 });
      case 1: throw new Error('private transport detail');
      case 2: return new Response(cases.get(url).replace('ver.6', ''));
      case 3: return new Response(cases.get(url).replaceAll('sample', 'x').replace('サンプル問題', '免責事項'));
      case 4: return new Response('<h1>公式テキスト</h1>Maintenance');
      case 5: return new Response('<h1>過去問題</h1><a href="https://elsewhere.invalid/exam.pdf">試験問題</a>');
      case 6: return new Response('{"tag_name":"<b>missing</b>"}');
    }
  };
  const failed = await checkSources({ previous, request: unavailable });
  assert.ok(failed.rows.every(r => r.status === 'failed' && r.note && !r.note.includes('private')));
  assert.deepEqual(failed.rows.map(r => r.digest), previous.rows.map(r => r.digest));
  const retry = await checkSources({ previous: failed, request: mock() });
  assert.ok(retry.rows.every(r => r.status === 'same'));
  const firstFailure = await checkSources({ request: unavailable });
  assert.ok(firstFailure.rows.every(r => r.status === 'failed' && !r.digest));
  const recovery = await checkSources({ previous: firstFailure, request: mock() });
  assert.ok(recovery.rows.every(r => r.status === 'baseline'));
});

test('an aborted check issues no requests and a single failed source does not block the others', async () => {
  let calls = 0;
  const previous = await checkSources({ signal: AbortSignal.abort(), request: async () => { calls++; } });
  assert.equal(calls, 0);
  assert.ok(previous.rows.every(r => r.status === 'failed'));
  const report = await checkSources({ previous, request: mock((text, i) => i === 6 ? 'not JSON' : text) });
  assert.equal(report.rows.filter(r => r.status === 'baseline').length, 6);
  assert.equal(report.rows[6].status, 'failed');
});
