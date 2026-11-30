// Talks to the server. The browser never sees API keys; all evaluation is server-side.

export class ApiError extends Error {
  constructor(code, message, retryable) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

async function readJson(res) {
  try {
    return await res.json();
  } catch (_) {
    return null;
  }
}

export async function getConfig() {
  const res = await fetch('/api/config', { cache: 'no-store' });
  if (!res.ok) throw new ApiError('config_failed', 'Could not load server configuration.', true);
  return res.json();
}

export async function getChallenges() {
  const res = await fetch('/data/challenges.json', { cache: 'no-store' });
  if (!res.ok) throw new ApiError('challenges_failed', 'Could not load sample challenges.', true);
  return res.json();
}

/** Submits both prompts and the challenge. Rejects with ApiError on any failure. */
export async function evaluate(payload, signal) {
  let res;
  try {
    res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw new ApiError('cancelled', 'The evaluation was cancelled.', false);
    throw new ApiError('network_error', 'Could not reach the Prompt Battle server. Is it still running?', true);
  }
  const data = await readJson(res);
  if (!res.ok || !data || !data.result) {
    const e = data && data.error;
    throw new ApiError((e && e.code) || 'unknown_error', (e && e.message) || `The server returned an error (HTTP ${res.status}).`, e ? Boolean(e.retryable) : true);
  }
  return data.result;
}
