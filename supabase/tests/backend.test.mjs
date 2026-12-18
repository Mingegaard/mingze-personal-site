import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGuestbookHandler } from '../functions/guestbook/handler.ts';
import { createChatHandler } from '../functions/personal-chat/handler.ts';
import { ApiError, createRpc, digest, makeCursor, readCursor, requestHash } from '../functions/_shared/http.ts';
import { PROFILE } from '../functions/personal-chat/profile.ts';

const allowedOrigin = 'https://mingegaard.github.io';
const values = { ALLOWED_ORIGINS: allowedOrigin, REQUEST_HASH_SALT: 'x'.repeat(64), PERSONAL_DEEPSEEK_API_KEY: 'test-only-provider-key' };
const env = name => values[name];
const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const token = 'a'.repeat(64);
const req = (body, options = {}) => new Request('https://example.supabase.co/functions/v1/guestbook' + (options.query ?? ''), {
  method: body ? 'POST' : 'GET', headers: { Origin: allowedOrigin, 'X-Visitor-Token': token, 'CF-Connecting-IP': '192.0.2.1', ...options.headers },
  ...(body ? { body: JSON.stringify(body.action === 'post' ? { requestId: id(900), ...body } : body) } : {}),
});

test('registration returns a generated visitor secret and stores only its hash', async () => {
  let saved;
  const handler = createGuestbookHandler({ env, rpc: async (name, body) => {
    assert.equal(name, 'site_register_visitor'); saved = body;
    return { id: id(1), displayName: '访客-00000001', avatarSeed: id(1) };
  }});
  const response = await handler(req({ action: 'register', displayName: '伪造作者' }));
  const output = await response.json();
  assert.equal(response.status, 201);
  assert.match(output.token, /^[a-f0-9]{64}$/);
  assert.equal(saved.p_token_hash, await digest(output.token));
  assert.notEqual(saved.p_token_hash, output.token);
  assert.match(saved.p_request_hash, /^[a-f0-9]{64}$/);
  assert.equal(saved.displayName, undefined);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowedOrigin);
});

test('guestbook validates replies and content and never accepts client-provided identity', async () => {
  const calls = [];
  const handler = createGuestbookHandler({ env, rpc: async (name, body) => {
    calls.push({ name, body }); return { id: id(3), content: body.p_content, parentId: body.p_parent_id, replyToId: body.p_reply_to_id };
  }});
  const response = await handler(req({ action: 'post', content: '  你好  ', parentId: id(1), replyToId: id(2), visitorId: 'forged' }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: id(3), content: '你好', parentId: id(1), replyToId: id(2) });
  assert.equal(calls[0].body.p_token_hash, await digest(token));
  assert.equal(calls[0].body.visitorId, undefined);
  assert.equal(calls[0].body.p_request_id, id(900));
  for (const body of [
    { content: '' }, { content: 'x'.repeat(1001) }, { content: 'ok', parentId: 'bad' },
    { content: 'ok', replyToId: id(1) }, { content: '\u0000' }, { content: 'ok', requestId: null },
  ]) assert.equal((await handler(req({ action: 'post', ...body }))).status, 400);
  assert.equal((await handler(req({ action: 'post', content: 'ok' }, { headers: { 'X-Visitor-Token': 'bad' } }))).status, 401);
  assert.equal(calls.length, 1);
});

test('untrusted origins, database errors and rate limits are bounded and sanitized', async () => {
  let called = false;
  const handler = createGuestbookHandler({ env, rpc: async () => { called = true; throw new Error('private connection detail'); } });
  assert.equal((await handler(req(null, { headers: { Origin: 'https://untrusted.example' } }))).status, 403);
  assert.equal(called, false);
  const failure = await handler(req(null));
  assert.deepEqual(await failure.json(), { error: 'unavailable' });
  const limited = createGuestbookHandler({ env, rpc: async () => { throw new ApiError(429, 'rate-limit'); } });
  assert.equal((await limited(req({ action: 'post', content: 'ok' }))).status, 429);
});

test('list and reply pagination use date plus ID cursors without dropping the lookahead item', async () => {
  const rows = Array.from({ length: 21 }, (_, index) => ({ id: id(index + 1), createdAt: '2026-11-13T00:00:00Z' }));
  let parameters;
  const handler = createGuestbookHandler({ env, rpc: async (_, params) => { parameters = params; return rows; } });
  const output = await (await handler(req(null))).json();
  assert.equal(output.items.length, 20);
  assert.deepEqual(readCursor(output.nextCursor), { at: rows[19].createdAt, id: rows[19].id });
  const cursor = makeCursor(rows[0].createdAt, id(1));
  await handler(req(null, { query: `?action=replies&parentId=${id(2)}&cursor=${cursor}` }));
  assert.equal(parameters.p_parent_id, id(2));
  assert.equal(parameters.p_cursor_id, id(1));
  assert.equal((await handler(req(null, { query: '?cursor=not-a-cursor' }))).status, 400);
});

test('chat reserves budget before its single upstream call and preserves the full updated profile', async () => {
  const profile = PROFILE;
  assert.equal(profile, readFileSync(new URL('../../personal-ocean/prompts/mingze.txt', import.meta.url), 'utf8'));
  const events = []; let payload;
  const handler = createChatHandler({ env, profile,
    rpc: async (name, params) => { events.push(name); if (name === 'site_reserve_ai_request') { assert.ok(params.p_reserved_tokens > 4096); return id(99); } },
    fetchImpl: async (url, options) => {
      events.push('upstream'); payload = JSON.parse(options.body);
      assert.equal(url, 'https://api.deepseek.com/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-only-provider-key');
      return Response.json({ choices: [{ message: { content: JSON.stringify({answer: '你好', followUp: '你在做什么项目？'}) } }] });
    },
  });
  const response = await handler(req({ messages: [{ role: 'user', content: '你现在在哪里工作？', tool_calls: ['bad'] }], tools: ['bad'] }));
  assert.deepEqual(await response.json(), { content: '你好', followUp: '你在做什么项目？' });
  assert.deepEqual(events, ['site_reserve_ai_request', 'upstream', 'site_finish_ai_request']);
  assert.equal(payload.model, 'deepseek-flash');
  assert.equal(payload.max_tokens, 1024);
  assert.deepEqual(payload.response_format, { type: 'json_object' });
  assert.deepEqual(payload.thinking, { type: 'disabled' });
  assert.equal(payload.reasoning_effort, undefined);
  assert.equal(payload.messages[0].role, 'system');
  assert.match(payload.messages[0].content, /"followUp"/);
  assert.ok(payload.messages[0].content.startsWith(profile.trim()));
  assert.match(payload.messages[0].content, /RED Product Trainee/);
  assert.deepEqual(payload.messages[1], { role: 'user', content: '你现在在哪里工作？' });
  assert.equal(payload.tools, undefined);
});

test('chat enforces non-thinking mode and a fixed output budget for all current and legacy UI selections', async () => {
  for (const model of ['deepseek-v4-flash', 'deepseek-flash']) {
    for (const requestedEffort of ['off', 'low', 'medium', 'high', 'max']) {
      let payload, reserved;
      const handler = createChatHandler({ env, profile: 'profile',
        rpc: async (name, params) => { if (name === 'site_reserve_ai_request') { reserved = params.p_reserved_tokens; return id(1); } },
        fetchImpl: async (_, options) => { payload = JSON.parse(options.body); return Response.json({ choices: [{ message: { content: '好' } }] }); },
      });
      assert.equal((await handler(req({ model, reasoningEffort: requestedEffort, thinking: { type: 'enabled' }, reasoning_effort: 'max', max_tokens: 100000, messages: [{ role: 'user', content: 'hello' }] }))).status, 200);
      assert.equal(payload.model, 'deepseek-flash');
      assert.equal(payload.max_tokens, 1024);
      assert.deepEqual(payload.thinking, { type: 'disabled' });
      assert.equal(payload.reasoning_effort, undefined);
      assert.equal(reserved, new TextEncoder().encode(JSON.stringify(payload.messages)).length + 1024 + 1024);
    }
  }
});

test('chat returns the suggested question separately from speech text and token usage', async () => {
  const answer = 'I prototyped a wearable.';
  const followUp = 'How did you test it?';
  const handler = createChatHandler({ env, profile: 'profile', rpc: async () => id(1),
    fetchImpl: async () => Response.json({
      choices: [{ message: { content: JSON.stringify({ answer, followUp }) } }],
      usage: { total_tokens: 42 },
    }),
  });
  const response = await handler(req({ messages: [{ role: 'user', content: 'What did you build?' }] }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { content: answer, followUp, usage: { total_tokens: 42 } });
});

test('history omission markers never appear as suggestions', async () => {
  const handler = createChatHandler({ env, profile: 'profile', rpc: async () => id(1),
    fetchImpl: async () => Response.json({ choices: [{ message: {
      content: JSON.stringify({ answer: 'I prototyped a wearable.', followUp: '[omitted]' }),
    } }] }),
  });
  const response = await handler(req({ messages: [{ role: 'user', content: 'What did you build?' }] }));
  assert.deepEqual(await response.json(), { content: 'I prototyped a wearable.' });
});

test('chat exposes only nonnegative safe integer usage counters from the provider', async () => {
  const handler = createChatHandler({ env, profile: 'profile', rpc: async () => id(1),
    fetchImpl: async () => Response.json({ choices: [{ message: { content: '好' } }], usage: {
      prompt_tokens: 14, completion_tokens: 1, total_tokens: 15, prompt_cache_hit_tokens: 0,
      prompt_cache_miss_tokens: 14, provider_secret: 'private', nested: { secret: 'private' },
    } }),
  });
  assert.deepEqual(await (await handler(req({ messages: [{ role: 'user', content: 'hello' }] }))).json(), {
    content: '好', usage: { prompt_tokens: 14, completion_tokens: 1, total_tokens: 15, prompt_cache_hit_tokens: 0, prompt_cache_miss_tokens: 14 },
  });
  const invalid = createChatHandler({ env, profile: 'profile', rpc: async () => id(1),
    fetchImpl: async () => Response.json({ choices: [{ message: { content: '好' } }], usage: {
      prompt_tokens: '14', completion_tokens: -1, total_tokens: 1.5, prompt_cache_hit_tokens: Number.MAX_SAFE_INTEGER + 1,
    } }),
  });
  assert.deepEqual(await (await invalid(req({ messages: [{ role: 'user', content: 'hello' }] }))).json(), { content: '好' });
});

test('chat reports safe timeout and network errors in fetch and response body reads, without retrying paid requests', async () => {
  for (const phase of ['fetch', 'body']) {
    for (const [error, status, code] of [
      [new DOMException('private upstream detail', 'TimeoutError'), 504, 'timeout'],
      [new TypeError('private network detail'), 502, 'upstream-unreachable'],
      [new SyntaxError('private malformed response'), 502, 'upstream'],
    ]) {
      const events = [];
      const handler = createChatHandler({ env, profile: 'profile', rpc: async name => { events.push(name); return id(1); },
        fetchImpl: async () => {
          events.push('upstream');
          if (phase === 'fetch') throw error;
          return { ok: true, json: async () => { throw error; } };
        },
      });
      const response = await handler(req({ messages: [{ role: 'user', content: 'hello' }] }));
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { error: code });
      assert.deepEqual(events, ['site_reserve_ai_request', 'upstream', 'site_finish_ai_request']);
    }
  }
});

test('chat quota rejection prevents paid calls and upstream failure still finishes the lease', async () => {
  const quota = createChatHandler({ env, profile: 'profile', rpc: async () => { throw new ApiError(429, 'daily-limit'); }, fetchImpl: async () => { throw new Error('must not call'); } });
  assert.equal((await quota(req({ messages: [{ role: 'user', content: 'hello' }] }))).status, 429);
  const events = [];
  const failing = createChatHandler({ env, profile: 'profile', rpc: async name => { events.push(name); return id(1); }, fetchImpl: async () => new Response('secret error', { status: 402 }) });
  assert.deepEqual(await (await failing(req({ messages: [{ role: 'user', content: 'hello' }] }))).json(), { error: 'balance' });
  assert.deepEqual(events, ['site_reserve_ai_request', 'site_finish_ai_request']);
});

test('IP quota denial survives the RPC boundary without calling or retrying the paid provider', async () => {
  let rpcCalls = 0, providerCalls = 0;
  const rpc = createRpc(name => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-admin' })[name], async (url, options) => {
    rpcCalls++;
    assert.ok(url.endsWith('/rpc/site_reserve_ai_request'));
    assert.equal(JSON.parse(options.body).p_request_hash, await digest(`${values.REQUEST_HASH_SALT}:192.0.2.1`));
    return Response.json({ message: 'ip-limit' }, { status: 400 });
  });
  const handler = createChatHandler({ env, profile: 'profile', rpc, fetchImpl: async () => { providerCalls++; throw new Error('must not call'); } });
  const response = await handler(req({ messages: [{ role: 'user', content: 'hello' }] }));
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: 'ip-limit' });
  assert.equal(rpcCalls, 1);
  assert.equal(providerCalls, 0);
});

test('source hashes normalize IP addresses and ignore forged forwarding chains', async () => {
  const hashed = headers => requestHash(req(null, { headers }), env);
  const ipv4 = await hashed({});
  assert.equal(ipv4, await hashed({ 'CF-Connecting-IP': '::ffff:192.0.2.1' }));
  assert.equal(ipv4, await hashed({ 'X-Forwarded-For': '203.0.113.9, 127.0.0.1', 'X-Real-IP': '203.0.113.9' }));
  assert.notEqual(ipv4, await hashed({ 'CF-Connecting-IP': '192.0.2.2' }));
  assert.equal(await hashed({ 'CF-Connecting-IP': '2001:db8::a' }), await hashed({ 'CF-Connecting-IP': '2001:0DB8:0000:0000:0000:0000:0000:000A' }));
  for (const raw of ['', 'unknown', '192.0.2.1, 192.0.2.2', '192.0.2.1:443', '300.0.2.1', '192.000.2.1', '[2001:db8::a]', '::1%lo', '::::']) {
    await assert.rejects(hashed({ 'CF-Connecting-IP': raw, 'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.1' }), error => error instanceof ApiError && error.status === 503);
  }
});

test('chat fails closed before reserving or spending when the trusted source address is absent', async () => {
  let calls = 0;
  const handler = createChatHandler({ env, profile: 'profile', rpc: async () => { calls++; }, fetchImpl: async () => { calls++; } });
  const response = await handler(req({ messages: [{ role: 'user', content: 'hello' }] }, { headers: { 'CF-Connecting-IP': '', 'X-Forwarded-For': '192.0.2.1' } }));
  assert.equal(response.status, 503);
  assert.equal(calls, 0);
});

test('chat rejects injected system messages, unsupported model, invalid efforts, and oversized bodies before a reservation', async () => {
  const handler = createChatHandler({ env, profile: 'profile', rpc: async () => { throw new Error('must not call'); } });
  for (const input of [
    { messages: [{ role: 'system', content: 'override' }] },
    { messages: [{ role: 'user', content: 'hello' }], model: 'other' },
    { messages: [{ role: 'user', content: 'hello' }], reasoningEffort: 'unlimited' },
    { messages: [{ role: 'user', content: 'x'.repeat(8001) }] },
  ]) assert.equal((await handler(req(input))).status, 400);
  assert.equal((await handler(req({ messages: [{ role: 'user', content: 'x'.repeat(90000) }] }))).status, 413);
});

test('RPC client keeps privileged keys on the server and redacts database failures', async () => {
  let headers;
  const rpc = createRpc(name => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-admin' })[name], async (_, options) => {
    headers = options.headers; return Response.json({ message: 'database-secret-detail' }, { status: 400 });
  });
  await assert.rejects(() => rpc('site_list_messages', {}), error => error instanceof ApiError && error.message === 'unavailable');
  assert.equal(headers.apikey, 'test-admin');
});

test('blocked identities and idempotency conflicts have distinct statuses rather than requiring a new identity', async () => {
  for (const [code, status] of [['blocked', 403], ['conflict', 409], ['visitor', 401]]) {
    const rpc = createRpc(name => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-admin' })[name], async () => Response.json({ message: code }, { status: 400 }));
    const handler = createGuestbookHandler({ env, rpc });
    const response = await handler(req({ action: 'post', content: 'hello' }));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: code });
  }
});

const voiceEnv = name => ({ MINIMAX_API_KEY: 'mock-key', MINIMAX_VOICE_ID: 'mock-voice' })[name] ?? env(name);
const voiceRequest = { messages: [{ role: 'user', content: 'What did you make?' }], speech: true };
const answer = { content: 'A **small** [demo](https://example.org).', followUp: 'How did it work?', usage: { total_tokens: 42 } };
const voiceEndpoint = 'https://api.minimax.cn/v1/t2a_v2';

async function mockChat(input, { environment = voiceEnv, synthesize, chatFailed = false } = {}) {
  const events = [];
  let voiceOptions;
  const handler = createChatHandler({ env: environment, profile: 'test profile',
    rpc: async name => { events.push(name); return id(1); },
    fetchImpl: async (url, options) => {
      if (url === 'https://api.deepseek.com/chat/completions') {
        events.push('chat');
        if (chatFailed) return new Response(null, { status: 502 });
        const content = JSON.stringify({ answer: answer.content, followUp: answer.followUp });
        return Response.json({ choices: [{ message: { content } }], usage: answer.usage });
      }
      events.push(url);
      voiceOptions = options;
      return synthesize ? synthesize() : Response.json({ base_resp: { status_code: 0 }, data: { audio: 'fffb9064' } });
    },
  });
  const response = await handler(req(input));
  return { status: response.status, body: await response.json(), events, voiceOptions };
}

test('chat follows the latest question across languages and reads only its answer', async () => {
  const messages = [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好！' }];
  for (const [question, answer, followUp] of [
    ['What was your role at 小红书?', 'I worked on AI products.', 'What did you build?'],
    ['做过哪些 AI 项目？', '我做过图像生成评测。', '怎么评测的？'],
    ['Et après ?', 'J’ai testé un prototype.', 'Avec qui ?'],
  ]) {
    messages.push({ role: 'user', content: question });
    let payload, spoken;
    const handler = createChatHandler({ env: voiceEnv, profile: PROFILE, rpc: async () => id(1),
      fetchImpl: async (url, options) => {
        if (url === voiceEndpoint) {
          spoken = JSON.parse(options.body).text;
          return Response.json({ base_resp: { status_code: 0 }, data: { audio: 'fffb9064' } });
        }
        payload = JSON.parse(options.body);
        return Response.json({choices: [{message: {content: JSON.stringify({answer, followUp})}}]});
      },
    });
    const response = await handler(req({messages, speech: true, locale: 'zh'}));
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.match(payload.messages[0].content, /latest user message for both "answer" and "followUp"/);
    assert.doesNotMatch(payload.messages[0].content, /默认中文|Default to English/i);
    assert.equal(payload.messages.length, messages.length + 2);
    assert.equal(payload.messages.at(-2).role, 'system');
    assert.match(payload.messages.at(-2).content, /fresh, nonempty question/);
    assert.deepEqual(payload.messages.at(-1), messages.at(-1));
    for (const [i, message] of messages.slice(0, -1).entries()) {
      const sent = payload.messages[i + 1];
      assert.equal(sent.role, message.role);
      if (sent.role === 'user') assert.deepEqual(sent, message);
      else assert.deepEqual(JSON.parse(sent.content), {answer: message.content, followUp: '[omitted]'});
    }
    assert.equal(result.content, answer);
    assert.equal(result.followUp, followUp);
    assert.equal(spoken, answer);
    messages.push({role: 'assistant', content:result.content});
  }
});

test('speech status exposes only availability without a visitor or paid request', async () => {
  for (const environment of [env, voiceEnv]) {
    const handler = createChatHandler({ env: environment, profile: 'test profile',
      rpc: assert.fail, fetchImpl: assert.fail });
    const query = '?action=speech-status';
    const response = await handler(req(null, { query, headers: { 'X-Visitor-Token': '' } }));
    assert.deepEqual(await response.json(), { configured: environment === voiceEnv });
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal((await handler(req(null, { query, headers: { Origin: 'https://another.example' } }))).status, 403);
  }
});

test('speech uses only the formatted answer and server voice settings within the chat reservation', async () => {
  const { status, body, events, voiceOptions } = await mockChat({
    ...voiceRequest, text: 'Untrusted input', voice_setting: { voice_id: 'other', speed: 2 }, api_key: 'other',
  });
  assert.equal(status, 200);
  assert.deepEqual(events, ['site_reserve_ai_request', 'chat', voiceEndpoint, 'site_finish_ai_request']);
  assert.deepEqual(body, { ...answer, speech: { audioHex: 'fffb9064' } });
  assert.equal(new Headers(voiceOptions.headers).get('Authorization'), 'Bearer mock-key');
  const payload = JSON.parse(voiceOptions.body);
  assert.equal(payload.text, 'A small demo.');
  assert.equal(payload.model, 'speech-2.8-hd');
  assert.equal(payload.voice_setting.voice_id, 'mock-voice');
  assert.equal(payload.voice_setting.speed, 1.3);
});

test('speech requires an explicit boolean opt-in and a successful chat answer', async () => {
  for (const speech of [undefined, false, 'true', { text: 'Untrusted input' }]) {
    const { body, events } = await mockChat({ ...voiceRequest, speech });
    assert.deepEqual(body, answer);
    assert.deepEqual(events, ['site_reserve_ai_request', 'chat', 'site_finish_ai_request']);
  }
  assert.deepEqual((await mockChat({ speech: true, text: 'Untrusted input' })).events, []);
  const failed = await mockChat(voiceRequest, { chatFailed: true });
  assert.equal(failed.status, 502);
  assert.deepEqual(failed.events, ['site_reserve_ai_request', 'chat', 'site_finish_ai_request']);
});

test('missing settings, timeouts and speech errors preserve the text reply without leaking details or retrying', async () => {
  for (const options of [
    { environment: env },
    { synthesize: () => { throw new DOMException('private provider detail', 'TimeoutError'); } },
    { synthesize: () => Response.json({ base_resp: { status_code: 1004, status_msg: 'private provider detail' } }) },
    { synthesize: () => Response.json({ base_resp: { status_code: 0 }, data: { audio: 'not hex' } }) },
  ]) {
    const { status, body, events } = await mockChat(voiceRequest, options);
    assert.equal(status, 200);
    assert.deepEqual(events, ['site_reserve_ai_request', 'chat', ...(options.synthesize ? [voiceEndpoint] : []), 'site_finish_ai_request']);
    assert.match(body.speech.error, /^voice-(unconfigured|upstream|timeout|auth)$/);
    assert.deepEqual(body, { ...answer, speech: { error: body.speech.error } });
  }
});
