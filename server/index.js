'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const { loadEnvFile } = require('./env');
const { loadConfig, publicConfig } = require('./config');
const { createEvaluator } = require('./evaluator');
const { EvaluationError } = require('./errors');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendError(res, err) {
  if (err instanceof EvaluationError) {
    return sendJson(res, err.status, { error: err.toJSON() });
  }
  // Unknown failures: never leak internals or submitted content.
  console.error('Unexpected error:', err && err.message);
  return sendJson(res, 500, { error: { code: 'internal_error', message: 'Something went wrong on the server. Please retry.', retryable: true } });
}

/** Reads the request body, enforcing a hard size limit (also for chunked bodies without Content-Length). */
function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => new EvaluationError('payload_too_large', 'That request is too large.');
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      req.resume(); // drain so the 413 response can be delivered
      reject(tooLarge());
      return;
    }
    const chunks = [];
    let size = 0;
    let exceeded = false;
    req.on('data', (chunk) => {
      if (exceeded) return; // keep draining, stop buffering
      size += chunk.length;
      if (size > maxBytes) {
        exceeded = true;
        chunks.length = 0;
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!exceeded) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch (_) {
    res.writeHead(400, SECURITY_HEADERS);
    return res.end('Bad request');
  }
  if (rel.includes('\0')) {
    res.writeHead(400, SECURITY_HEADERS);
    return res.end('Bad request');
  }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end('Forbidden');
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': stat.size
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/**
 * Builds the HTTP server. Exported so tests can start it on an ephemeral port
 * with a fake evaluator or fake provider.
 */
function createApp(config, evaluator = createEvaluator(config)) {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, 'http://localhost');
    res.on('finish', () => {
      // Log only method/path/status/timing - never request bodies.
      if (url.pathname.startsWith('/api/')) console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    });

    try {
      if (url.pathname === '/api/config' && req.method === 'GET') {
        return sendJson(res, 200, publicConfig(config));
      }

      if (url.pathname === '/api/evaluate') {
        if (req.method !== 'POST') {
          res.setHeader('allow', 'POST');
          return sendJson(res, 405, { error: { code: 'method_not_allowed', message: 'Use POST.', retryable: false } });
        }
        if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
          throw new EvaluationError('invalid_request', 'Content-Type must be application/json.');
        }
        const raw = await readBody(req, config.limits.maxBodyBytes);
        let body;
        try {
          body = JSON.parse(raw);
        } catch (_) {
          throw new EvaluationError('invalid_request', 'Request body is not valid JSON.');
        }
        const result = await evaluator.evaluate(body);
        return sendJson(res, 200, { result });
      }

      if (url.pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: { code: 'not_found', message: 'Unknown API route.', retryable: false } });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, SECURITY_HEADERS);
        return res.end('Method not allowed');
      }
      return serveStatic(req, res, url.pathname);
    } catch (err) {
      return sendError(res, err);
    }
  });
}

function start() {
  loadEnvFile();
  const config = loadConfig();
  const server = createApp(config);
  server.listen(config.port, () => {
    console.log(`\n  PROMPT BATTLE ARENA  ->  http://localhost:${config.port}\n`);
    if (config.configured) {
      console.log(`  Live AI evaluation: ENABLED (${config.provider} / ${config.model})`);
    } else {
      console.log('  Live AI evaluation: not configured. Demonstration Mode is available.');
      console.log(`  ${config.problem || `Missing: ${config.missing.join(', ')}`}  (see README: copy .env.example to .env)`);
    }
    console.log('');
  });
  return server;
}

if (require.main === module) start();

module.exports = { createApp, start };
