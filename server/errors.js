'use strict';

/**
 * One error type for everything that can go wrong while evaluating a battle.
 * `code` is stable and machine-readable; `message` is safe to show to the
 * facilitator (it never contains API keys or submitted prompts).
 */

const STATUS = {
  invalid_request: 400,
  payload_too_large: 413,
  not_configured: 503,
  rate_limited: 429,
  timeout: 504,
  provider_auth: 502,
  provider_error: 502,
  network_error: 502,
  invalid_response: 502,
  internal_error: 500
};

const RETRYABLE = new Set([
  'rate_limited',
  'timeout',
  'provider_error',
  'network_error',
  'invalid_response'
]);

class EvaluationError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'EvaluationError';
    this.code = code;
    this.status = options.status || STATUS[code] || 500;
    this.retryable = options.retryable !== undefined ? options.retryable : RETRYABLE.has(code);
    this.details = options.details;
  }

  toJSON() {
    const out = { code: this.code, message: this.message, retryable: this.retryable };
    if (this.details) out.details = this.details;
    return out;
  }
}

module.exports = { EvaluationError };
