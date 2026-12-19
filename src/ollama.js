import { request as httpRequest } from 'node:http';
import { CoachError } from './providers.js';
import { validModelId } from '../public/model-id.js';

const text = { type: 'string' };
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const array = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems });
const formats = {
  generate: object({
    ja: text, zh: text, choices: array(text,4,4),
    answer: {type: 'integer', enum:[0,1,2,3]}, hint: text, why: text,
  }),
  tutor: object({reply: text}),
  verify: object({answer:{type:'integer',enum:[-1,0,1,2,3]},reply:text}),
};

const offline = () =>
  new CoachError('missing', '无法连接本机 Ollama，请确认它已启动并监听 11434 端口。');
const invalid = () => new CoachError('failed', '本机 Ollama 返回异常，请检查模型和可用内存。');
const localOnly = () => new CoachError('model', '请从本机已安装的 Ollama 对话模型中选择。');

// Use a direct loopback socket. A system HTTP proxy, redirect response or a caller-supplied
// model name must never change the destination of a local exercise.
function json(request, path, payload, signal) {
  return new Promise((resolve, reject) => {
    const body = payload && Buffer.from(JSON.stringify(payload));
    const req = request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: '/api/' + path,
        method: body ? 'POST' : 'GET',
        agent: false,
        signal,
        headers: body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {},
      },
      (res) => {
        res.on('error', () => reject(invalid()));
        if (res.statusCode !== 200) {
          res.destroy();
          return reject(res.statusCode === 404 && body ? localOnly() : invalid());
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024) {
            res.destroy();
            reject(invalid());
          } else chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            reject(invalid());
          }
        });
      },
    );
    req.on('error', () => reject(offline()));
    req.end(body);
  });
}
function localChat(data) {
  return (
    !!data &&
    !data.remote_model &&
    !data.remote_host &&
    !data.details?.remote_model &&
    !data.details?.remote_host &&
    !/(?:^|[.:/_-])cloud(?:$|[.:/_-])/i.test(data.details?.parent_model || '') &&
    (!data.capabilities ||
      (Array.isArray(data.capabilities) && data.capabilities.includes('completion')))
  );
}

export function createOllama({ request = httpRequest } = {}) {
  async function list(signal) {
    const result = await json(request, 'tags', null, signal);
    if (!Array.isArray(result?.models)) throw invalid();
    const ids = new Set();
    for (const row of result.models) {
      const id = row?.name || row?.model;
      if (!id || !validModelId('ollama', id) || !localChat(row)) continue;
      if (row.model && !validModelId('ollama', row.model)) continue;
      ids.add(id);
    }
    return [...ids];
  }

  async function inspect(timeout = 2500) {
    try {
      const models = await list(AbortSignal.timeout(timeout));
      return { models, status: models.length ? 'ready' : 'empty' };
    } catch {
      return { models: [], status: 'missing' };
    }
  }

  async function ask({ model, mode, prompt, signal, timeout = 170000 }) {
    if (!validModelId('ollama', model)) throw localOnly();
    const deadline = AbortSignal.timeout(timeout);
    const stop = signal ? AbortSignal.any([deadline, signal]) : deadline;
    try {
      stop.throwIfAborted();
      // Recheck the exact installed model before each exercise, including custom IDs.
      const ids = await list(stop);
      if (!ids.length)
        throw new CoachError('model', '本机 Ollama 中没有可用的对话模型，请先安装一个本地模型。');
      const chosen = model || ids[0];
      const id = ids.includes(chosen) ? chosen : ids.find((name) => name === chosen + ':latest');
      if (!id) throw localOnly();
      const details = await json(request, 'show', { model: id }, stop);
      if (!localChat(details) || !details.details?.format) throw localOnly();
      const payload = {
        model: id,
        stream: false,
        messages: [{ role: 'user', content: prompt }],
        format: formats[mode],
        options: { temperature: 0.35, num_predict: mode === 'generate' ? 2048 : 1280 },
      };
      if (
        details.thinking?.values?.includes(false) ||
        (!details.thinking && details.capabilities?.includes('thinking'))
      )
        payload.think = false;
      const answer = await json(request, 'chat', payload, stop);
      const raw = answer?.message?.content;
      if (
        !localChat(answer) ||
        answer.done === false ||
        answer.error ||
        typeof raw !== 'string' ||
        !raw.trim()
      )
        throw invalid();
      return { model: id, raw };
    } catch (e) {
      if (signal?.aborted) throw new CoachError('aborted', '练习已取消');
      if (deadline.aborted) throw new CoachError('timeout', '本机 Ollama 响应超时，请尝试更小的模型。');
      throw e instanceof CoachError ? e : invalid();
    }
  }
  return { inspect, ask };
}
