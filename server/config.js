'use strict';

const PLACEHOLDER_KEYS = new Set(['', 'your-api-key-here', 'changeme', 'your_api_key']);

const PROVIDER_DEFAULTS = {
  openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
  anthropic: { model: 'claude-sonnet-5-5', baseUrl: 'https://api.anthropic.com' }
};

/** Limits shared by the server validation and (via /api/config) the browser UI. */
const LIMITS = Object.freeze({
  titleMax: 120,
  challengeMin: 10,
  challengeMax: 2000,
  taskMax: 1500,
  nameMax: 40,
  promptMin: 10,
  promptMax: 4000,
  maxBodyBytes: 64 * 1024
});

function toPositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function toOptionalNumber(value) {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Reads configuration from environment variables. Never throws: a missing or
 * incomplete provider setup simply yields `configured: false` plus a list of
 * what is missing, so the UI can explain it and offer Demonstration Mode.
 */
function loadConfig(env = process.env) {
  const provider = String(env.AI_PROVIDER || '').trim().toLowerCase();
  const apiKey = String(env.AI_API_KEY || '').trim();
  const defaults = PROVIDER_DEFAULTS[provider];
  const missing = [];
  let problem = null;

  if (!provider) {
    missing.push('AI_PROVIDER');
  } else if (!defaults) {
    problem = `AI_PROVIDER "${provider}" is not supported. Use "openai" or "anthropic".`;
  }
  if (PLACEHOLDER_KEYS.has(apiKey.toLowerCase())) missing.push('AI_API_KEY');

  return {
    port: toPositiveInt(env.PORT, 3000),
    provider,
    apiKey,
    model: String(env.AI_MODEL || '').trim() || (defaults && defaults.model) || '',
    baseUrl: (String(env.AI_BASE_URL || '').trim() || (defaults && defaults.baseUrl) || '').replace(/\/+$/, ''),
    timeoutMs: toPositiveInt(env.AI_TIMEOUT_MS, 60000),
    maxTokens: toOptionalNumber(env.AI_MAX_TOKENS),
    temperature: toOptionalNumber(env.AI_TEMPERATURE),
    configured: missing.length === 0 && !problem,
    missing,
    problem,
    limits: LIMITS
  };
}

/** The subset of config that is safe to expose to the browser. */
function publicConfig(config) {
  return {
    live: {
      available: config.configured,
      provider: config.configured ? config.provider : null,
      model: config.configured ? config.model : null,
      missing: config.missing,
      problem: config.problem
    },
    limits: config.limits
  };
}

module.exports = { loadConfig, publicConfig, LIMITS, PROVIDER_DEFAULTS };
