import { pathToFileURL } from 'node:url';
import { CoachError } from './providers.js';
import { service } from './service.js';

const maxBytes = 160000;
const generic = '本机服务暂时无法响应，请重试。';

/** Private UTF-8 NDJSON channel to the desktop host. No HTTP listener or .env lookup. */
export function startDesktop({
  input = process.stdin,
  output = process.stdout,
  app = service(),
} = {}) {
  const active = new Map();
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    for (const { controller } of active.values()) controller.abort();
    active.clear();
    input.destroy();
  }

  function send(message) {
    if (closed || output.destroyed) return;
    const line = JSON.stringify(message);
    if (!output.write(line + '\n')) input.pause();
  }
  const fail = (id, error) => send({ id, ok: false, error });

  async function dispatch(id, path, data) {
    if (path === 'cancel') {
      const pending = active.get(id);
      if (pending && !pending.controller.signal.aborted) {
        pending.controller.abort();
        fail(id, '已取消请求。');
      }
      return;
    }
    if (active.has(id)) return; // Never start a duplicate or settle the original twice.
    if (active.size >= 16) return fail(id, '请求过多，请稍后重试。');
    if (['tutor','generate','verify'].includes(path) && [...active.values()].some(a=>['tutor','generate','verify'].includes(a.path)))
      return fail(id, '已有请求在进行中，请稍候。');
    const controller = new AbortController();
    const { signal } = controller;
    active.set(id, { controller, path });
    try {
      const result = await app(path, data, signal);
      if (!signal.aborted) send({ id, ok: true, result });
    } catch (err) {
      if (!signal.aborted) fail(id, err instanceof CoachError ? err.publicMessage : generic);
    } finally {
      active.delete(id);
    }
  }

  function handle(line) {
    if (!line) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return fail(0, '请求格式有误。');
    }
    const { id, path, data = {} } = message ?? {};
    if (!Number.isSafeInteger(id) || id <= 0) return fail(0, '请求编号无效。');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(id, '请求格式有误。');
    void dispatch(id, path, data);
  }

  // Bound each individual frame before parsing it, even if no newline ever arrives.
  let buffer = '';
  let length = 0;
  function receive(chunk) {
    let start = 0;
    while (start < chunk.length && !closed) {
      const end = chunk.indexOf('\n', start);
      const piece = chunk.slice(start, end < 0 ? chunk.length : end);
      length += Buffer.byteLength(piece);
      if (length <= maxBytes) buffer += piece;
      if (end < 0) return;
      if (length > maxBytes) fail(0, '请求过长。');
      else handle(buffer.trim());
      buffer = '';
      length = 0;
      start = end + 1;
    }
  }
  input.on('end', close).on('close', close).on('error', close);
  output
    .on('error', close)
    .on('close', close)
    .on('drain', () => {
      if (!closed) input.resume();
    });
  send({ ready: true });
  input.setEncoding('utf8').on('data', receive);
  return { close };
}

if (import.meta.main ?? (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url))
  startDesktop();
