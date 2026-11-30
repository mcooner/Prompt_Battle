'use strict';

const { postJson } = require('./http');
const { EvaluationError } = require('../errors');

/**
 * Adapter for any OpenAI-compatible Chat Completions endpoint.
 * Provider interface: { name, model, complete({system, user, signal}) -> Promise<string> }
 */
class OpenAICompatibleProvider {
  constructor(config, fetchImpl) {
    this.name = 'openai';
    this.model = config.model;
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  async complete({ system, user, signal }) {
    const body = {
      model: this.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      response_format: { type: 'json_object' }
    };
    if (this.config.temperature !== undefined) body.temperature = this.config.temperature;
    if (this.config.maxTokens !== undefined) body.max_completion_tokens = this.config.maxTokens;

    const data = await postJson({
      url: `${this.config.baseUrl}/chat/completions`,
      headers: { authorization: `Bearer ${this.config.apiKey}` },
      body,
      signal,
      providerName: 'OpenAI-compatible provider',
      fetchImpl: this.fetchImpl
    });

    const choice = data && data.choices && data.choices[0];
    const text = choice && choice.message && choice.message.content;
    if (typeof text !== 'string' || !text.trim()) {
      throw new EvaluationError('invalid_response', 'The provider returned an empty response.');
    }
    return text;
  }
}

module.exports = { OpenAICompatibleProvider };
