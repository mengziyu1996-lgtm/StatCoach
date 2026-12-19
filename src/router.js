import {
  findTools,
  getModels,
  invoke,
  CoachError,
  ids,
  cliIds,
  names,
  validateModelId,
} from './providers.js';
import { createOllama } from './ollama.js';
import { readQuotas } from './quota.js';
import { validModelId } from '../public/model-id.js';
import { parseAnswer, promptFor } from './prompts.js';
export { ids, names, CoachError, validateModelId };

export function checkedModels(input = {}) {
  if (
    !input ||
    typeof input !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new CoachError('invalid', '模型设置应为各入口对应的模型 ID。');
  const selected = {};
  for (const id of Reflect.ownKeys(input)) {
    if (!ids.includes(id)) throw new CoachError('invalid', '模型设置含有未知入口。');
    const value = validateModelId(id, input[id]);
    if (value) selected[id] = value;
  }
  return selected;
}

const minimum = (pool) =>
  pool.windows.length ? Math.min(...pool.windows.map((w) => w.remaining)) : null;
export function rank(pools, route, now = Date.now()) {
  const candidates = pools.filter(
    (p) =>
      (route === 'auto' ? p.id !== 'ollama' : route === p.id) &&
      !['auth', 'missing', 'empty'].includes(p.status) &&
      minimum(p) !== 0 &&
      (!p.cooldown || now >= p.cooldown),
  );
  // Rotate among similarly available pools, avoiding one extra request per provider.
  const score = (p) => (minimum(p) ?? (p.status === 'ready' ? 0.65 : -1)) - 0.28 * (p.recent || 0);
  return candidates.sort((a, b) => score(b) - score(a)).map((p) => p.id);
}

/** Shared local SDK for the terminal and desktop app. No transcript is persisted here. */
export function createCoach({
  tools = findTools(),
  models = getModels(tools),
  probe = readQuotas,
  run = invoke,
  local = createOllama(),
  localTimeout = 170000,
  ttl = 90000,
  timeout = 95000,
} = {}) {
  let cache,
    loading,
    updatedAt = 0;
  const cooldowns = new Map();
  const recent = [];
  // A mistyped environment variable must never expose a key in the picker.
  const defaults = {};
  for (const id of ids) {
    const value = models[id] ?? '';
    const provider = id === 'gemini' && !tools.gemini ? 'agy' : id;
    defaults[id] = validModelId(provider, value) ? value : null;
  }
  async function cliStatus(refresh = false) {
    if (
      !cache ||
      refresh ||
      Date.now() - updatedAt > ttl ||
      (updatedAt &&
        Object.values(cache).some((p) =>
          p.windows.some((w) => w.resetAt > updatedAt && w.resetAt <= Date.now()),
        ))
    ) {
      loading ||= probe(tools)
        .then((result) => {
          cache = result;
          updatedAt = Date.now();
        })
        .finally(() => {
          loading = null;
        });
      await loading;
    }
    const pools = cliIds.map((id) => ({
      ...cache[id],
      id,
      name: names[id],
      model: defaults[id] === null ? '模型配置无效' : defaults[id] || '默认模型',
      cli: id === 'gemini' ? (tools.gemini ? 'gemini' : tools.agy ? 'agy' : 'gemini / agy') : id,
      recent: recent.filter((p) => p === id).length,
      cooldown: cooldowns.get(id) || 0,
    }));
    return { pools, updatedAt, next: rank(pools, 'auto')[0] || null };
  }
  async function status(refresh = false) {
    const [data, installed] = await Promise.all([cliStatus(refresh), local.inspect()]);
    data.pools.push({
      id: 'ollama',
      name: names.ollama,
      cli: 'ollama',
      local: true,
      status: installed.status,
      windows: [],
      cooldown: 0,
      recent: 0,
      model:
        defaults.ollama === null ? '模型配置无效' : defaults.ollama || installed.models[0] || '默认模型',
    });
    return data;
  }
  async function ask(input, { signal } = {}) {
    const req = { ...input, models: checkedModels(input.models) };
    if (!['auto',...ids].includes(req.route))
      throw new CoachError('invalid', '请选择模型入口。');
    const prompt = promptFor(req);
    // Local exercises never contact a CLI, even for quota checks or on errors.
    if (req.route === 'ollama') {
      const { model, raw } = await local.ask({
        model: req.models.ollama || defaults.ollama,
        mode: req.mode,
        prompt,
        signal,
        timeout: localTimeout,
      });
      return { ...parseAnswer(raw, req), provider: 'ollama', model, skipped: [] };
    }
    if (!tools.gemini && req.models.gemini) validateModelId('agy', req.models.gemini);
    const { pools } = await cliStatus();
    const order = rank(pools, req.route);
    if(req.mode==='verify'&&req.route==='auto'&&req.author)
      order.sort((a,b)=>Number(a===req.author)-Number(b===req.author));
    if (!order.length) {
      const reasons = pools
        .filter((p) => req.route === 'auto' || req.route === p.id)
        .map(
          (p) =>
            p.name +
            ' ' +
            (p.status === 'missing'
              ? '未安装'
              : p.status === 'auth'
                ? '请登录'
                : minimum(p) === 0
                  ? '额度已用完'
                  : '冷却中'),
        );
      throw new CoachError('unavailable', reasons.join('，') + '。请检查额度或切换入口。');
    }
    const skipped = [];
    for (const id of order) {
      if (signal?.aborted) throw new CoachError('aborted', '练习已取消');
      try {
        const legacy = id === 'gemini' && Boolean(tools.gemini);
        const bin = tools[id] || (id === 'gemini' ? tools.agy : null);
        const model = req.models[id] || defaults[id];
        if (model === null) throw new CoachError('model', '默认模型配置无效，请选择其他模型。');
        const raw = await run({
          bin,
          id: legacy ? 'legacy' : id,
          model,
          prompt,
          signal,
          timeout,
        });
        const answer = parseAnswer(raw, req);
        recent.push(id);
        if (recent.length > 5) recent.shift();
        return { ...answer, provider: id, model: model || '默认模型', skipped };
      } catch (error) {
        const err = error instanceof CoachError ? error : new CoachError('failed', 'CLI 调用失败');
        if (err.code === 'aborted' || signal?.aborted) throw err;
        // A rejected model must not put every other model on that provider on cooldown.
        const backoff = {
          quota: 300000,
          auth: 60000,
          network: 20000,
          failed: 20000,
          missing: 60000,
          timeout: 30000,
        };
        if (backoff[err.code]) cooldowns.set(id, Date.now() + backoff[err.code]);
        skipped.push({ id, reason: err.publicMessage });
      }
    }
    throw new CoachError(
      'unavailable',
      skipped.map((x) => names[x.id] + ' ' + x.reason).join('，') + '。',
    );
  }
  return { status, ask };
}
