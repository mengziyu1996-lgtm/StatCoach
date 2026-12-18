import childProcess from 'node:child_process';
import { validModelId } from '../public/model-id.js';
import { createOllama } from './ollama.js';

function options() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      /^(GEMINI_API_KEY|GOOGLE_API_KEY|STATCOACH_LIVE_KEY|OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY)$/i.test(
        key,
      )
    )
      delete env[key];
  }
  return { env, windowsHide: true, shell: false };
}

// agy models emits "<id>\t<display name>". Other providers share that listing
// but spend a different allowance, so only show native Gemini IDs here.
function agyModels(file, timeout) {
  if (!file) return [];
  return new Promise((resolve) => {
    childProcess
      .execFile(file, ['models'], { ...options(), timeout }, (err, text) => {
        if (err || typeof text !== 'string') return resolve([]);
        const ids = text.split(/\r?\n/).map((line) => line.split('\t', 1)[0].trim());
        resolve([...new Set(ids.filter((id) => id && validModelId('agy', id)))]);
      })
      .stdin.end();
  }).catch(() => []);
}

function codexModels(file, timeout) {
  if (!file) return [];
  return new Promise((resolve) => {
    const proc = childProcess.spawn(file, ['app-server', '--stdio'], options());
    const ids = new Set();
    let done = false,
      requestId = 0,
      buffer = '';
    const timer = setTimeout(() => finish(true), timeout);
    function finish(force = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve([...ids]);
      proc.stdin.end();
      if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) return;
      if (force) return proc.kill();
      const reap = setTimeout(() => proc.kill(), 800);
      reap.unref();
      proc.once('close', () => clearTimeout(reap));
    }
    const stop = () => finish();
    for (const stream of [proc, proc.stdin, proc.stdout, proc.stderr]) stream.on('error', stop);
    proc.once('close', stop);
    proc.stderr.resume();
    const send = (message) => proc.stdin.write(JSON.stringify(message) + '\n');
    function list(cursor) {
      send({
        id: ++requestId,
        method: 'model/list',
        params: { limit: 100, includeHidden: false, cursor },
      });
    }
    proc.stdout.setEncoding('utf8').on('data', (part) => {
      if (done) return;
      buffer += part;
      if (buffer.length > 2 * 1024 * 1024) return finish(true);
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg?.method || msg?.id !== requestId) continue;
        if (msg.error || !msg.result) return finish();
        if (requestId === 0) {
          send({ method: 'initialized', params: {} });
          list(null);
          continue;
        }
        const { data, nextCursor } = msg.result;
        if (!Array.isArray(data)) return finish();
        for (const row of data) {
          const id = row?.model || row?.id;
          if (!row?.hidden && id && validModelId('codex', id)) ids.add(id);
        }
        if (typeof nextCursor !== 'string' || !nextCursor || requestId >= 5) return finish();
        list(nextCursor);
      }
    });
    send({
      id: 0,
      method: 'initialize',
      params: { clientInfo: { name: 'statcoach', title: 'StatCoach', version: '1.2.0' } },
    });
  }).catch(() => []);
}

/** No inference or transcript. Claude aliases are suggestions, not an entitlement check. */
export async function readCatalog(tools = {}, { timeout = 8500, local = createOllama() } = {}) {
  const [codex, gemini, installed] = await Promise.all([
    codexModels(tools.codex, timeout),
    tools.gemini ? [] : agyModels(tools.agy, timeout),
    local.inspect(Math.min(timeout, 2500)),
  ]);
  return { codex, claude: ['sonnet', 'opus', 'haiku'], gemini, ollama: installed.models };
}
