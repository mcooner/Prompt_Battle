'use strict';

const { OpenAICompatibleProvider } = require('./openai');
const { AnthropicProvider } = require('./anthropic');
const { EvaluationError } = require('../errors');

const REGISTRY = {
  openai: OpenAICompatibleProvider,
  anthropic: AnthropicProvider
};

/**
 * Creates the configured provider. To add a new provider later, write an adapter
 * exposing `complete({ system, user, signal }) -> Promise<string>` and register it.
 */
function createProvider(config, fetchImpl) {
  if (!config.configured) {
    throw notConfigured(config);
  }
  const Provider = REGISTRY[config.provider];
  if (!Provider) throw notConfigured(config);
  return new Provider(config, fetchImpl);
}

function notConfigured(config) {
  const reason = config.problem
    ? config.problem
    : `Live AI evaluation is not configured (missing ${config.missing.join(' and ') || 'provider settings'}).`;
  return new EvaluationError(
    'not_configured',
    `${reason} Set the values in the .env file (see README), or choose Demonstration Mode.`,
    { retryable: false }
  );
}

module.exports = { createProvider, REGISTRY };
