import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { validModelId } from '../public/model-id.js';

const windows = process.platform === 'win32';
const isFile = (p) =>
  p && isAbsolute(p) && existsSync(p) && statSync(p, { throwIfNoEntry: false })?.isFile();
function resolveBin(name, override, extras) {
  if (override) return isFile(override) ? override : null;
  const binName = name + (windows ? '.exe' : '');
  const dirs = (process.env.PATH || '').split(delimiter).map((x) => x.replace(/^"|"$/g, ''));
  return [...dirs.map((dir) => join(dir, binName)), ...extras].find(isFile) || null;
}
// A Store install may expose codex.exe only to processes started inside the app.
function storeBinaries() {
  if (!windows) return [];
  const dir = join(process.env.ProgramFiles || 'C:\\Program Files', 'WindowsApps');
  try {
    return readdirSync(dir)
      .filter((s) => /^OpenAI\.Codex_[\d.]+_(x64|arm64)__2p2nqsd0c76g0$/.test(s))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((s) => join(dir, s, 'app', 'resources', 'codex.exe'));
  } catch {
    return [];
  }
}
export function findTools() {
  const e = process.env;
  const local = e.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  const npm = join(e.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'npm', 'node_modules');
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  const codexNative = join(
    npm,
    '@openai',
    'codex',
    'node_modules',
    '@openai',
    'codex-win32-' + process.arch,
    'vendor',
    arch + '-pc-windows-msvc',
    'bin',
    'codex.exe',
  );
  const google = e.STATCOACH_GOOGLE_CLI || (e.STATCOACH_GEMINI_BIN ? 'gemini' : 'auto');
  if (!['auto', 'gemini', 'agy'].includes(google))
    throw new Error('STATCOACH_GOOGLE_CLI 应为 auto、gemini 或 agy');
  const agy =
    google === 'gemini'
      ? null
      : resolveBin('agy', e.STATCOACH_AGY_BIN, [
          join(local, 'agy', 'bin', 'agy.exe'),
          join(homedir(), '.local', 'bin', 'agy'),
        ]);
  const gemini =
    google === 'agy'
      ? null
      : resolveBin('gemini', e.STATCOACH_GEMINI_BIN, [
          join(npm, '@google', 'gemini-cli', 'bundle', 'gemini.js'),
          join(npm, '@google', 'gemini-cli', 'dist', 'index.js'),
        ]);
  return {
    codex:
      resolveBin('codex', e.STATCOACH_CODEX_BIN, [codexNative, e.CODEX_APP_RUNTIME_CLI_PATH]) ||
      (!e.STATCOACH_CODEX_BIN && storeBinaries().find(isFile)) ||
      null,
    claude: resolveBin('claude', e.STATCOACH_CLAUDE_BIN, [
      join(homedir(), '.local', 'bin', windows ? 'claude.exe' : 'claude'),
      join(npm, '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
      join(local, 'Microsoft', 'WinGet', 'Links', 'claude.exe'),
    ]),
    agy: gemini ? null : agy,
    gemini,
  };
}

export const cliIds = ['gemini', 'claude', 'codex'];
export const ids = [...cliIds, 'ollama'];
export const names = { codex: 'Codex', gemini: 'Gemini', claude: 'Claude Code', ollama: 'Ollama' };
export function getModels(tools = {}) {
  return {
    gemini: process.env.STATCOACH_GEMINI_MODEL || (tools.gemini ? '' : 'gemini-4-carbon-low'),
    claude: process.env.STATCOACH_CLAUDE_MODEL || 'sonnet',
    codex: process.env.STATCOACH_CODEX_MODEL || '',
    ollama: process.env.STATCOACH_OLLAMA_MODEL || '',
  };
}
export class CoachError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.publicMessage = message;
  }
}
export function validateModelId(id, model) {
  if (!validModelId(id, model)) throw new CoachError('invalid', '模型 ID 格式有误，请检查模型和入口。');
  return model;
}
export function classify(detail) {
  if (
    /quota|usage.limit|rate.limit|limit (?:has been )?reached|resource.exhausted|429\b|out of credits|insufficient.credit|额度|超出限制/i.test(
      detail,
    )
  )
    return new CoachError('quota', '额度不足或触发限流');
  if (/sign ?in|not logged|unauth|log ?in|authentication|401\b|token expired|登录/i.test(detail))
    return new CoachError('auth', '需要在终端登录');
  if (
    /unknown model|unsupported model|model.*(not found|invalid|unavailable|not available|not supported|does not exist|cannot be used)|invalid model|(?:no|not have) access to (?:the )?model/i.test(
      detail,
    )
  )
    return new CoachError('model', '模型不可用，请核对模型名');
  if (/network|fetch failed|timed out|timeout|unreachable|connection|ECONN/i.test(detail))
    return new CoachError('network', '连接失败，请检查网络');
  return new CoachError('failed', 'CLI 调用失败，请在终端检查登录和模型');
}
export function command(id, model = '', prompt) {
  if (!validModelId(id === 'gemini' ? 'agy' : id, model) || (id === 'gemini' && !model))
    throw new CoachError('model', '模型名须与额度池匹配');
  if (id === 'codex')
    return {
      args: [
        'exec',
        '--ephemeral',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '--ignore-user-config',
        '--disable',
        'shell_tool',
        '--disable',
        'unified_exec',
        '--disable',
        'apps',
        '--disable',
        'hooks',
        '-c',
        'web_search="disabled"',
        '-c',
        'model_reasoning_effort="low"',
        ...(model ? ['--model', model] : []),
        '--color',
        'never',
        '-',
      ],
      input: prompt,
    };
  if (id === 'claude')
    return {
      args: [
        '-p',
        '--output-format',
        'json',
        '--safe-mode',
        '--tools',
        '',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--max-turns',
        '1',
        ...(model ? ['--model', model] : []),
      ],
      input: prompt,
    };
  if (id === 'legacy')
    return {
      args: [
        '--output-format',
        'json',
        '--admin-policy',
        'no-tools.toml',
        ...(model ? ['--model', model] : []),
        '-p',
        'Follow the statistics teaching instructions in stdin. Use no tools.',
      ],
      input: prompt,
    };
  if (id !== 'gemini') throw new CoachError('model', '模型名须与额度池匹配');
  const settings = {
    agentMode: '',
    toolPermission: 'strict',
    allowNonWorkspaceAccess: false,
    useG1Credits: false,
  };
  return {
    args: [
      '--settings',
      JSON.stringify(settings),
      '--disable-slash-commands',
      '--model',
      model,
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
    ],
    input: JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n',
  };
}
export function extract(id, stdout, stderr, code) {
  if (id === 'codex') {
    if (code === 0 && stdout.trim()) return stdout.trim();
    throw classify(stderr);
  }
  if (id === 'claude' || id === 'legacy') {
    let payload;
    try {
      payload = JSON.parse(stdout);
    } catch {}
    const response = id === 'claude' ? payload?.result : payload?.response;
    if (
      code === 0 &&
      !payload?.is_error &&
      !payload?.error &&
      typeof response === 'string' &&
      response.trim()
    )
      return response.trim();
    throw classify(
      [payload?.error?.message, JSON.stringify(payload?.error), response, stderr].join(' '),
    );
  }
  const lines = stdout.trim().split(/\r?\n/);
  for (const line of lines.reverse()) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.event !== 'result') continue;
    const r = e.result;
    if (code === 0 && r?.status === 'SUCCESS' && r.response?.trim()) return r.response.trim();
    throw classify(JSON.stringify(r) + ' ' + stderr);
  }
  throw classify(stderr);
}
function run(bin, id, cmd, cwd, signal, timeout) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CoachError('aborted', '练习已取消'));
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (
        /^STATCOACH_LIVE_KEY$/i.test(key) ||
        (id !== 'legacy' && /^(?:GOOGLE|GEMINI)_API_KEY$/i.test(key)) ||
        (id !== 'claude' && /^ANTHROPIC_API_KEY$/i.test(key)) ||
        (id !== 'codex' && /^(?:OPENAI|CODEX)_API_KEY$/i.test(key))
      )
        delete env[key];
    }
    const js = /\.[cm]?js$/i.test(bin);
    const child = spawn(js ? process.execPath : bin, js ? [bin, ...cmd.args] : cmd.args, {
      cwd,
      windowsHide: true,
      env,
      shell: false,
    });
    let stdout = '',
      stderr = '',
      failure;
    function cancel(err) {
      failure ||= err;
      child.kill();
    }
    const abort = () => cancel(new CoachError('aborted', '练习已取消'));
    const timer = setTimeout(() => cancel(new CoachError('timeout', 'CLI 响应超时')), timeout);
    signal?.addEventListener('abort', abort, { once: true });
    child.on('error', (e) => {
      failure ||= e.code === 'ENOENT' ? new CoachError('missing', '找不到 CLI') : classify(e.message);
    });
    child.stdout.setEncoding('utf8').on('data', (s) => {
      stdout += s;
      if (stdout.length > 4_000_000) cancel(new CoachError('oversize', 'CLI 返回内容过长'));
    });
    child.stderr.setEncoding('utf8').on('data', (s) => {
      stderr = (stderr + s).slice(-12000);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (failure) return reject(failure);
      try {
        resolve(extract(id, stdout, stderr, code));
      } catch (err) {
        reject(err);
      }
    });
    child.stdin.on('error', () => {}); // early exits are classified on close
    child.stdin.end(cmd.input);
  });
}
export async function invoke({ bin, id, model, prompt, signal, timeout = 55000 }) {
  if (!bin) throw new CoachError('missing', '未找到 CLI');
  const cmd = command(id, model, prompt);
  const dir = await mkdtemp(join(tmpdir(), 'statcoach-'));
  try {
    if (id === 'legacy') {
      const file = join(dir, 'no-tools.toml');
      await writeFile(file, '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n');
      cmd.args[cmd.args.indexOf('--admin-policy') + 1] = file;
    }
    return await run(bin, id, cmd, dir, signal, timeout);
  } finally {
    await rm(dir, { force: true, recursive: true, maxRetries: 2 }).catch(() => {});
  }
}
