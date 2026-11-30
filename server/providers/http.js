'use strict';

const { EvaluationError } = require('../errors');

/** Pulls a short, safe error message out of a provider's JSON error body. */
function extractProviderMessage(bodyText) {
  try {
    const data = JSON.parse(bodyText);
    const msg = (data && data.error && (data.error.message || data.error)) || data.message;
    if (typeof msg === 'string') return msg.replace(/\s+/g, ' ').slice(0, 200);
  } catch (_) {
    /* not JSON */
  }
  return '';
}

/**
 * POSTs JSON and maps every failure to an EvaluationError.
 * The API key travels only in `headers` and is never included in any message.
 */
async function postJson({ url, headers, body, signal, providerName, fetchImpl = fetch }) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal
    });
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      throw new EvaluationError('timeout', `The ${providerName} request was cancelled or timed out.`);
    }
    throw new EvaluationError('network_error', `Could not reach the ${providerName} service. Check the network connection and AI_BASE_URL.`);
  }

  const text = await response.text().catch(() => '');
  if (response.ok) {
    try {
      return JSON.parse(text);
    } catch (_) {
      throw new EvaluationError('invalid_response', `${providerName} returned a response that was not valid JSON.`);
    }
  }

  const detail = extractProviderMessage(text);
  const suffix = detail ? ` Provider said: "${detail}"` : '';
  if (response.status === 401 || response.status === 403) {
    throw new EvaluationError('provider_auth', `${providerName} rejected the API key or permissions (HTTP ${response.status}). Check AI_API_KEY.${suffix}`);
  }
  if (response.status === 429) {
    throw new EvaluationError('rate_limited', `${providerName} rate limit or quota reached (HTTP 429). Wait a moment and retry.${suffix}`);
  }
  if (response.status >= 500) {
    throw new EvaluationError('provider_error', `${providerName} had a server problem (HTTP ${response.status}). Try again shortly.${suffix}`);
  }
  throw new EvaluationError('provider_error', `${providerName} rejected the request (HTTP ${response.status}). Check AI_MODEL and AI_BASE_URL.${suffix}`, { retryable: false });
}

module.exports = { postJson };
