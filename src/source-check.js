import { createHash } from 'node:crypto';

const jss = 'https://www.toukei-kentei.jp';
const sources = [
  ['統計検定 2級', jss + '/grade/grade2/', 'base', /統計検定2級/],
  ['統計検定 準1級', jss + '/grade/grade_pre-1', 'research', /統計検定準1級/],
  ['DS検定 ★', 'https://www.datascientist.or.jp/dscertification/what/', 'career', /データサイエンティスト検定|DS検定/],
  ['統計検定 DS発展', jss + '/grade/ds_advanced/', 'ml', /データサイエンス発展|DS発展/],
  ['官方教材与习题集', jss + '/preparation/books/', 'books', /公式テキスト|公式問題集/],
  ['历年试卷目录', jss + '/preparation/kakomon/', 'past', /過去問/],
  ['StatCoach 发布版本', 'https://api.github.com/repos/mengziyu1996-lgtm/StatCoach/releases/latest', 'release'],
];
const unique = values => [...new Set(values)].sort();
const clean = html => html.replace(/<[^>]*>/g, '').normalize('NFKC')
  .replace(/&(?:nbsp|#160|#xA0);|\s+/gi, '');
const digest = values => createHash('sha256').update(JSON.stringify(unique(values))).digest('hex');
class CheckError extends Error {}
const verify = ok => {
  if (!ok) throw new CheckError('未识别到预期资料，请查看官网。');
};

// Only inspect the link metadata. Never request PDFs or use links as fetch targets.
function documents(main, base, kind) {
  const found = [];
  const origin = new URL(base).origin;
  for (const m of main.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = m[1].match(/(?:^|\s)href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'<>]+))/i);
    if (!href) continue;
    let u;
    try { u = new URL((href[1] || href[2] || href[3]).replace(/&amp;/gi, '&'), base); }
    catch { continue; }
    if (u.origin !== origin || u.username || u.password || !/\.pdf$/i.test(u.pathname)) continue;
    const description = u.pathname + ' ' + clean(m[2]);
    // Application manuals, venue notices and registration forms change independently.
    if (kind === 'career' && !/practice|sample|模擬|例題|試験範囲|スキルチェックリスト|出題範囲/i.test(description)) continue;
    if (kind === 'past' && !/過去|試験|問題|解答|正解|解説|\/past\/|kakomon|grade|pbt|ans|exam/i.test(description)) continue;
    if (['base','research','ml'].includes(kind) &&
        !/grade|hani|sample|syllabus|範囲|問題|サンプル|例題|解説|解答|正解/i.test(description)) continue;
    const revisions = new URLSearchParams();
    for (const [k,v] of u.searchParams) {
      if (/^(v|ver|version|rev|revision|edition)$/i.test(k)) revisions.set(k.toLowerCase(), v);
    }
    revisions.sort();
    u.search = revisions.toString();
    u.hash = '';
    found.push({ url: u.href, description });
  }
  return found;
}

function pageSummary(html, url, kind, heading) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style|nav|footer|header|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const main = body.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1] ?? body;
  const text = clean(main);
  verify(heading.test(clean(main.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] ?? text)));
  const docs = documents(main, url, kind);
  const files = unique(docs.map(d => d.url));
  const fields = [...files];
  const result = {};
  if (files.length) result.links = files.length;
  if (kind === 'books') {
    const titles = unique([...main.matchAll(/<div\b[^>]*\bclass=["']ttl["'][^>]*>([\s\S]*?)<\/div>/gi)]
      .map(m => clean(m[1])).filter(s => /統計検定|公式問題集|公式テキスト/.test(s)));
    const isbns = unique([...text.matchAll(/ISBN(?:-13)?:?(97[89](?:[-‐‑–−ー]?\d){10})/gi)]
      .map(m => m[1].replace(/\D/g, '')));
    verify(isbns.length && titles.length);
    fields.push(...isbns, ...titles);
    result.note = '检出 ' + isbns.length + ' 个 ISBN，另核对书名及勘误链接。';
  } else if (kind === 'past') {
    verify(files.length);
    const excludesCBT = text.includes('CBT方式試験の過去問題は掲載されていません');
    result.note = excludesCBT ? '目录注明不刊登 CBT 历年试题。' : '检查公开试卷及解答链接。';
    if (excludesCBT) fields.push('excludes-cbt');
  } else if (kind === 'career') {
    const version = text.match(/スキルチェックリスト(?:ver(?:sion)?\.?|第)(\d+(?:\.\d+)?)/i)?.[1];
    verify(version && docs.some(d => /practice|sample|模擬|例題/i.test(d.description)));
    fields.push('skills:' + version);
    const edition = text.match(/模擬問題.{0,60}?(\d{4}年\d{1,2}月(?:\d{1,2}日)?更新)/)?.[1];
    if (edition) fields.push(edition);
    result.note = '技能清单 v' + version + (edition ? '，模拟题于 ' + edition + '。' : '。');
  } else {
    const versions = unique([...text.matchAll(/バージョン[:：]?(\d{4,8}(?:\.\d+)?版)/g)].map(m => m[1]));
    verify(versions.length && docs.some(d => /grade_range|hani|syllabus|範囲/i.test(d.description)));
    if (kind === 'ml') verify(docs.some(d => /sample|サンプル|例題/i.test(d.description)));
    fields.push(...versions);
    // A revised outline may coexist with the current one on the same page.
    const dates = [...main.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(m => clean(m[1])).filter(row => row.includes('出題範囲'))
      .flatMap(row => row.match(/\d{4}年\d{1,2}月(?:\d{1,2}日)?(?:まで|から|以降)/g) || []);
    fields.push(...dates);
    result.note = '考纲版本 ' + versions.join('、') + (dates.length ? '，请核对适用日期。' : '。');
  }
  return { ...result, digest: digest(fields) };
}

function releaseSummary(text) {
  let data;
  try { data = JSON.parse(text); } catch { verify(false); }
  const tag = data?.tag_name;
  verify(typeof tag === 'string' && /^[a-z0-9][a-z0-9._+/-]{0,95}$/i.test(tag) && !data.draft && !data.prerelease);
  return { digest: digest([tag]), note: '最新正式版 ' + tag + '。' };
}

// Bound the decoded body even when the server compresses it or omits Content-Length.
async function readBody(response) {
  const max = 3 * 1024 * 1024;
  if (!response.body?.getReader) {
    const text = await response.text();
    verify(text.length <= max);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > max) throw new CheckError('页面过大，本次未比较。');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function checkSources({ previous, request = fetch, signal } = {}) {
  const prior = Array.isArray(previous?.rows) ? previous.rows : [];
  const rows = await Promise.all(sources.map(async ([title, url, kind, heading]) => {
    const old = prior.find(row => row?.url === url)?.digest;
    const baseline = typeof old === 'string' && /^[a-f0-9]{64}$/.test(old) ? old : '';
    const timeout = AbortSignal.timeout(12000);
    const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      active.throwIfAborted();
      const response = await request(url, {
        method: 'GET', credentials: 'omit', redirect: 'error', signal: active,
        headers: { 'User-Agent': 'StatCoach-SourceCheck/1.0',
          Accept: kind === 'release' ? 'application/vnd.github+json' : 'text/html' },
      });
      if (!response.ok) {
        await response.body?.cancel?.().catch(() => {});
        throw new CheckError('读取失败（HTTP ' + response.status + '）。');
      }
      const text = await readBody(response);
      active.throwIfAborted();
      const summary = kind === 'release' ? releaseSummary(text) : pageSummary(text, url, kind, heading);
      const status = !baseline ? 'baseline' : summary.digest === baseline ? 'same' : 'changed';
      return { title, url, status, ...summary };
    } catch (e) {
      const note = signal?.aborted ? '已取消。' : timeout.aborted ? '访问超时。'
        : e instanceof CheckError ? e.message : '暂时无法读取，请稍后重试。';
      return { title, url, status: 'failed', digest: baseline, note };
    }
  }));
  return { checkedAt: new Date().toISOString(), rows };
}
