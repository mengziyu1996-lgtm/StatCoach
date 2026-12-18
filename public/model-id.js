// Shared by the picker and SDK. A model ID is one argument, never a path, key, or list of flags.
export function validModelId(id, model) {
  if (!['codex', 'claude', 'gemini', 'legacy', 'agy', 'live', 'ollama'].includes(id)) return false;
  if (typeof model !== 'string' || model.length > 96) return false;
  if (model === '') return true;
  if (/(?:^|[.:/_-])(?:sk[-_]|AIza|AQ\.|ya29\.|gh[pousr]_|github_pat_|eyJ[A-Za-z0-9_-]+\.)/i.test(model))
    return false;
  if (id === 'ollama')
    return (
      !model.includes('..') &&
      !/(?:^|[.:/_-])cloud(?:$|[.:/_-])/i.test(model) &&
      /^(?:[a-z0-9][a-z0-9_.-]*\/){0,2}[a-z0-9][a-z0-9_.-]*(?::[a-z0-9][a-z0-9_.-]*)?$/i.test(model)
    );
  const base = id === 'claude' ? model.replace(/\[1m\]$/, '') : model;
  if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(base) || base.includes('..')) return false;
  if (id === 'codex' || id === 'claude') return true;
  if (model === 'auto') return id === 'legacy' || id === 'gemini';
  return /^gemini-[a-z0-9][a-z0-9_.-]*$/.test(model);
}
