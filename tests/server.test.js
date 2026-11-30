'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/index');
const { loadConfig } = require('../server/config');
const { parseEnv } = require('../server/env');
const { validBody } = require('./helpers');

async function withServer(config, fn) {
  const server = createApp(config);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origLog = console.log;
  console.log = () => {};
  try {
    await fn(base);
  } finally {
    console.log = origLog;
    await new Promise((resolve) => server.close(resolve));
  }
}

const post = (base, body, headers = { 'content-type': 'application/json' }) =>
  fetch(`${base}/api/evaluate`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('GET /api/config never exposes the API key and reports live availability', async () => {
  const cfg = loadConfig({ AI_PROVIDER: 'openai', AI_API_KEY: 'sk-super-secret', AI_MODEL: 'm1' });
  await withServer(cfg, async (base) => {
    const res = await fetch(`${base}/api/config`);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!text.includes('sk-super-secret'));
    const data = JSON.parse(text);
    assert.equal(data.live.available, true);
    assert.equal(data.live.model, 'm1');
  });
  await withServer(loadConfig({}), async (base) => {
    const data = await (await fetch(`${base}/api/config`)).json();
    assert.equal(data.live.available, false);
    assert.ok(data.live.missing.includes('AI_API_KEY'));
  });
});

test('POST /api/evaluate (demo) returns a labeled result', async () => {
  await withServer(loadConfig({}), async (base) => {
    const res = await post(base, validBody());
    assert.equal(res.status, 200);
    const { result } = await res.json();
    assert.equal(result.evaluation.aiGenerated, false);
    assert.ok(['a', 'b', 'tie'].includes(result.winner));
  });
});

test('POST /api/evaluate (live, unconfigured) returns 503 not_configured', async () => {
  await withServer(loadConfig({}), async (base) => {
    const res = await post(base, validBody({ mode: 'live' }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, 'not_configured');
  });
});

test('POST /api/evaluate rejects bad JSON, wrong content type and invalid input', async () => {
  await withServer(loadConfig({}), async (base) => {
    assert.equal((await post(base, '{nope')).status, 400);
    assert.equal((await post(base, JSON.stringify(validBody()), { 'content-type': 'text/plain' })).status, 400);
    const res = await post(base, validBody({ challenge: '' }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'invalid_request');
  });
});

test('POST /api/evaluate enforces the request size limit', async () => {
  await withServer(loadConfig({}), async (base) => {
    const res = await post(base, JSON.stringify({ junk: 'x'.repeat(200 * 1024) }));
    assert.equal(res.status, 413);
  });
});

test('only POST is allowed on /api/evaluate; unknown API routes 404', async () => {
  await withServer(loadConfig({}), async (base) => {
    assert.equal((await fetch(`${base}/api/evaluate`)).status, 405);
    assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  });
});

test('static files are served with security headers and path traversal is blocked', async () => {
  await withServer(loadConfig({}), async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.ok(res.headers.get('content-security-policy'));
    assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status === 200, false);
    assert.equal((await fetch(`${base}/nope.txt`)).status, 404);
  });
});

test('.env parser handles comments, quotes and blank values', () => {
  const env = parseEnv('# c\nAI_PROVIDER=openai\nAI_API_KEY="abc def"\nAI_MODEL=\n\nBAD LINE\n');
  assert.deepEqual(env, { AI_PROVIDER: 'openai', AI_API_KEY: 'abc def', AI_MODEL: '' });
});

test('.env parser tolerates a UTF-8 BOM (Windows Notepad)', () => {
  assert.deepEqual(parseEnv('\uFEFFAI_PROVIDER=openai\nAI_API_KEY=k'), { AI_PROVIDER: 'openai', AI_API_KEY: 'k' });
});

test('oversized chunked request (no Content-Length) still gets a clean 413 response', async () => {
  await withServer(loadConfig({}), async (base) => {
    const big = JSON.stringify({ junk: 'x'.repeat(300 * 1024) });
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } });
    const res = await fetch(`${base}/api/evaluate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half' });
    assert.equal(res.status, 413);
  });
});

test('null-byte and malformed static paths are rejected cleanly', async () => {
  await withServer(loadConfig({}), async (base) => {
    assert.equal((await fetch(`${base}/index.html%00.js`)).status, 400);
    assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
  });
});
