import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuestbookHandler } from '../functions/guestbook/handler.ts';
import { ApiError, digest, requestHash } from '../functions/_shared/http.ts';

const endpoint = 'https://example.supabase.co/functions/v1/guestbook';
const origin = 'https://gaomingze.com';
const salt = 'x'.repeat(32);
const env = key => ({ ALLOWED_ORIGINS: origin, REQUEST_HASH_SALT: salt })[key];
const token = 'a'.repeat(64);
const requestId = crypto.randomUUID();
const post = (fields = {}, headers = {}) => new Request(endpoint, {
  method: 'POST',
  headers: { Origin: origin, 'X-Visitor-Token': token, 'CF-Connecting-IP': '192.0.2.10', ...headers },
  body: JSON.stringify({ action: 'like', requestId, ...fields }),
});

test('public likes read returns an uncached site total, including zero, without registering anyone', async () => {
  const calls = [];
  const handler = createGuestbookHandler({ env, rpc: async (...args) => { calls.push(args); return 0; } });
  const response = await handler(new Request(endpoint + '?action=likes', { headers: { Origin: origin } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { count: 0 });
  assert.deepEqual(calls, [['site_like_count', {}]]);
});

test('like uses the established visitor, normalized edge IP and a stable request ID only', async () => {
  const calls = [];
  const handler = createGuestbookHandler({ env, rpc: async (...args) => { calls.push(args); return 19; } });
  const spoof = '203.0.113.12';
  for (const [header, expected] of [['::ffff:c000:20a', '192.0.2.10'], ['2001:0DB8::1', '2001:db8::1']]) {
    const request = post({ ip: spoof, visitorId: 'fake', count: 900, messageId: 'ignored' },
      { 'CF-Connecting-IP': header, 'X-Forwarded-For': spoof, 'X-Real-IP': spoof });
    const response = await handler(request);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { count: 19 });
    assert.deepEqual(calls.at(-1), ['site_like', {
      p_token_hash: await digest(token), p_ip: expected, p_request_id: requestId,
    }]);
    assert.equal(await requestHash(request, env), await digest(salt + ':' + expected));
  }
});

test('rejects bad request IDs, disallowed origins, missing identity and untrusted forwarding chains before RPC', async () => {
  let calls = 0;
  const handler = createGuestbookHandler({ env, rpc: async () => ++calls });
  assert.equal((await handler(post({ requestId: 'invalid' }))).status, 400);
  assert.equal((await handler(post({}, { Origin: 'https://other.example' }))).status, 403);
  assert.equal((await handler(post({}, { 'X-Visitor-Token': '' }))).status, 401);
  for (const ip of ['', '192.0.2.100, 192.0.2.101', '192.0.2.999', '2001:db8::1/64']) {
    const res = await handler(post({ ip: '192.0.2.1' }, { 'CF-Connecting-IP': ip, 'X-Forwarded-For': '192.0.2.1' }));
    assert.equal(res.status, 503);
  }
  assert.equal(calls, 0);
});

test('likes fail closed on unexpected results and keep IPs out of public errors', async () => {
  for (const result of [{ count: 5, ip: '192.0.2.10' }, -1, null, '12', 1.1]) {
    const handler = createGuestbookHandler({ env, rpc: async () => result });
    for (const request of [new Request(endpoint + '?action=likes'), post()]) {
      const response = await handler(request);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'unavailable' });
    }
  }
  for (const [error, status, code] of [[new Error('192.0.2.10'), 503, 'unavailable'], [new ApiError(429, 'rate-limit'), 429, 'rate-limit']]) {
    const handler = createGuestbookHandler({ env, rpc: async () => { throw error; } });
    const response = await handler(post());
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: code });
  }
});
