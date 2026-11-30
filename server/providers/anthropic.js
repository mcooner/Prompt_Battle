'use strict';

const { postJson } = require('./http');
const { EvaluationError } = require('../errors');

/** Adapter for the Anthropic Messages API. Same provider interface as the others. */
class AnthropicProvider {
  constructor(config, fetchImpl) {
    this.name = 'anthropic';
    this.model = config.model;
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  async complete({ system, user, signal }) {
    const body = {
      model: this.model,
      max_tokens: this.config.maxTokens !== undefined ? this.config.maxTokens : 4096,
      system,
      messages: [{ role: 'user', content: user }]
    };
    if (this.config.temperature !== undefined) body.temperature = this.config.temperature;

    const data = await postJson({
      url: `${this.config.baseUrl}/v1/messages`,
      headers: { 'x-api-key': this.config.apiKey, 'anthropic-version': '2023-06-01' },
      body,
      signal,
      providerName: 'Anthropic',
      fetchImpl: this.fetchImpl
    });

    const blocks = Array.isArray(data && data.content) ? data.content : [];
    const text = blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
    if (!text.trim()) {
      throw new EvaluationError('invalid_response', 'The provider returned an empty response.');
    }
    return text;
  }
}

module.exports = { AnthropicProvider };
