import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const stored = [];
const makeEnv = (overrides = {}) => ({
  DB: {
    prepare(sql) {
      return {
        async first() { return { ready: 1 }; },
        bind(...values) {
          return { async run() { stored.push({ sql, values }); return { success: true }; } };
        }
      };
    }
  },
  FORM_LIMITER: { async limit() { return { success: true }; } },
  TURNSTILE_SECRET_KEY: 'test-secret',
  TURNSTILE_SITE_KEY: 'test-site-key',
  RESEND_API_KEY: 'test-resend-key',
  EMAIL_FROM: 'Stratax Test <website@example.com>',
  CONTACT_TO: 'hello@stratax.tech',
  SITE_HOSTNAMES: 'stratax.tech,www.stratax.tech',
  ASSETS: { async fetch() { return new Response('asset'); } },
  ...overrides
});

const validPayload = {
  name: 'Ayesha Khan',
  organisation: 'Northstar Distribution',
  contactMethod: 'email',
  contact: 'ayesha@example.com',
  area: 'Management reporting and dashboards',
  message: 'We prepare reports in several spreadsheets and want a consistent management view.',
  privacyAccepted: true,
  website: '',
  turnstileToken: 'a-valid-turnstile-token-value'
};

const request = (payload, headers = {}) => new Request('https://stratax.tech/api/enquiries', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://stratax.tech', 'CF-Connecting-IP': '192.0.2.10', ...headers },
  body: JSON.stringify(payload)
});

const makeContext = tasks => ({ waitUntil(promise) { tasks.push(promise); } });

test('GET /api/config exposes only the public Turnstile key', async () => {
  const response = await worker.fetch(new Request('https://stratax.tech/api/config'), makeEnv(), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { turnstileSiteKey: 'test-site-key' });
});

test('GET /api/health checks the D1 binding', async () => {
  const response = await worker.fetch(new Request('https://stratax.tech/api/health'), makeEnv(), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('rejects cross-origin submissions', async () => {
  const response = await worker.fetch(request(validPayload, { Origin: 'https://malicious.example' }), makeEnv(), makeContext([]));
  assert.equal(response.status, 403);
});

test('rejects oversized content before parsing', async () => {
  const response = await worker.fetch(new Request('https://stratax.tech/api/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://stratax.tech', 'Content-Length': '999999' },
    body: '{}'
  }), makeEnv(), makeContext([]));
  assert.equal(response.status, 413);
});

test('returns a neutral acknowledgement for honeypot hits without inserting a row', async () => {
  const before = stored.length;
  const response = await worker.fetch(request({ ...validPayload, website: 'filled-by-bot' }), makeEnv(), makeContext([]));
  assert.equal(response.status, 202);
  assert.equal(stored.length, before);
});

test('stores a valid enquiry before sending its notification', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (String(url).includes('challenges.cloudflare.com')) {
      return new Response(JSON.stringify({ success: true, action: 'contact', hostname: 'stratax.tech' }), { status: 200 });
    }
    if (String(url).includes('api.resend.com')) return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    throw new Error(`Unexpected network request: ${url}`);
  };

  try {
    const tasks = [];
    const before = stored.length;
    const response = await worker.fetch(request(validPayload), makeEnv(), makeContext(tasks));
    assert.equal(response.status, 202);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.ok(body.reference);
    const writes = stored.slice(before);
    assert.ok(writes.some(item => /INSERT INTO enquiries/.test(item.sql)));
    assert.ok(writes.length >= 1);
    await Promise.all(tasks);
    assert.equal(requests.length, 2);
    assert.match(requests[1].url, /api\.resend\.com/);
    assert.equal(stored.at(-1).values[1], body.reference);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not store when Turnstile verification fails', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 200 });
  try {
    const before = stored.length;
    const response = await worker.fetch(request(validPayload), makeEnv(), makeContext([]));
    assert.equal(response.status, 400);
    assert.equal(stored.length, before);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
