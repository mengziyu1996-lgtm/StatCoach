import childProcess from 'node:child_process';

const empty = (status) => ({ status, windows: [] });
const fraction = (n) => Math.max(0, Math.min(1, n));
const report = (windows) => (windows.length ? { status: 'ok', windows } : empty('unknown'));

function cliOptions(forClaude = false) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      /^(GEMINI_API_KEY|GOOGLE_API_KEY|STATCOACH_LIVE_KEY|OPENAI_API_KEY|CODEX_API_KEY)$/i.test(key) ||
      (!forClaude && /^ANTHROPIC_API_KEY$/i.test(key))
    )
      delete env[key];
  }
  return { env, windowsHide: true, shell: false };
}

// Never send raw CLI errors, account details or credentials to the caller.
function failure(error, diagnostic = '') {
  if (error?.code === 'ENOENT') return empty('missing');
  const message = [error?.message, diagnostic].join(' ');
  const auth =
    /\b(401|unauthenticated|unauthorized|not logged in|not signed in|log[ -]?in|sign[ -]?in|authentication required|requires chatgpt authentication)\b|未登录|请登录/i;
  return empty(auth.test(message) ? 'auth' : 'unknown');
}

function parseCodex(result) {
  const limits = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
  const windows = [];
  for (const key of ['primary', 'secondary']) {
    const entry = limits?.[key];
    if (!Number.isFinite(entry?.usedPercent)) continue;
    const minutes = entry.windowDurationMins;
    let label = key;
    if (Number.isFinite(minutes) && minutes > 0) {
      label = minutes === 10080 ? 'weekly' : minutes % 60 ? minutes + 'm' : minutes / 60 + 'h';
    }
    windows.push({
      label,
      remaining: fraction((100 - entry.usedPercent) / 100),
      resetAt: Number.isFinite(entry.resetsAt) ? entry.resetsAt * 1000 : null,
    });
  }
  return report(windows);
}

function probeCodex(file, timeout) {
  if (!file) return empty('missing');
  return new Promise((resolve) => {
    const proc = childProcess.spawn(file, ['app-server', '--stdio'], cliOptions());
    let done = false;
    let initialized = false;
    let buffer = '';
    let diagnostic = '';
    const timer = setTimeout(() => finish(empty('unknown'), true), timeout);
    function finish(value, force = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
      proc.stdin.end();
      if (proc.pid && proc.exitCode === null && proc.signalCode === null) {
        if (force) proc.kill();
        else {
          // App Server exits on EOF. Bound cleanup if it doesn't.
          const reap = setTimeout(() => proc.kill(), 800);
          reap.unref();
          proc.once('close', () => clearTimeout(reap));
        }
      }
    }
    const fail = (err) => finish(failure(err, diagnostic));
    proc.on('error', fail);
    proc.once('close', () => fail());
    for (const stream of [proc.stdin, proc.stdout, proc.stderr]) stream.on('error', fail);
    proc.stderr.setEncoding('utf8').on('data', (data) => {
      diagnostic = (diagnostic + data).slice(-4096);
    });
    const send = (message) => proc.stdin.write(JSON.stringify(message) + '\n');
    proc.stdout.setEncoding('utf8').on('data', (data) => {
      if (done) return;
      buffer += data;
      if (buffer.length > 1024 * 1024) return finish(empty('unknown'), true);
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        // Ignore notifications and server-initiated requests.
        if (message?.method || message?.id !== (initialized ? 1 : 0)) continue;
        if (message.error) return fail(message.error);
        if (initialized) return finish(parseCodex(message.result));
        initialized = true;
        send({ method: 'initialized', params: {} });
        send({ id: 1, method: 'account/rateLimits/read' });
      }
    });
    send({
      id: 0,
      method: 'initialize',
      params: { clientInfo: { name: 'statcoach', title: 'StatCoach', version: '1.0.0' } },
    });
  }).catch((err) => failure(err));
}

function parseAgy(payload) {
  const groups = payload?.command?.data?.groups;
  if (!Array.isArray(groups) || payload.status === 'ERROR') {
    return failure(payload?.error, JSON.stringify(payload));
  }
  const windows = [];
  for (const group of groups) {
    if (!Array.isArray(group?.buckets)) continue;
    for (const bucket of group.buckets) {
      const match = /^gemini-(5h|weekly)$/.exec(bucket?.id);
      if (!match || !Number.isFinite(bucket.remaining_fraction)) continue;
      const time = Date.parse(bucket.reset_time);
      windows.push({
        label: match[1],
        remaining: fraction(bucket.remaining_fraction),
        resetAt: Number.isFinite(time) ? time : null,
      });
    }
  }
  return report(windows);
}

// Claude Code returns exit code 1 with a valid JSON result when signed out.
function parseClaude(payload) {
  if (typeof payload?.loggedIn !== 'boolean') return empty('unknown');
  return empty(payload.loggedIn ? 'ready' : 'auth');
}

function probeJson(file, args, parse, timeout) {
  if (!file) return empty('missing');
  return new Promise((resolve) => {
    childProcess
      .execFile(file, args, { ...cliOptions(parse === parseClaude), timeout }, (err, stdout, stderr) => {
        try {
          const result = parse(JSON.parse(stdout));
          if (!err || result.status === 'auth') return resolve(result);
        } catch {
          // Older CLI versions may send a plain-text diagnostic.
        }
        resolve(failure(err, stderr + '\n' + stdout));
      })
      .stdin.end();
  }).catch((err) => failure(err));
}

/** Read independent local CLI states without sending a prompt or spending a turn. */
export async function readQuotas({ codex, agy, claude, gemini }, { timeout = 12000 } = {}) {
  const [openai, google, anthropic] = await Promise.all([
    probeCodex(codex, timeout),
    gemini ? empty('ready') : probeJson(agy, ['usage', '--json'], parseAgy, timeout),
    probeJson(claude, ['auth', 'status'], parseClaude, timeout),
  ]);
  return { codex: openai, gemini: google, claude: anthropic };
}
