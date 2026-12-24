import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadModel } from '../public/portrait/portrait-model.js';

const model = readFileSync(new URL('../public/portrait/model.bin', import.meta.url));
const glb = gunzipSync(model);

test('portrait accepts the compressed model and a browser-decoded GLB', async t => {
  for (const bytes of [model, glb]) {
    const request = t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
    assert.deepEqual(Buffer.from(await loadModel()), glb);
    assert.equal(request.mock.callCount(), 1);
    assert.equal(request.mock.calls[0].arguments[1].cache, 'force-cache');
    request.mock.restore();
  }
});

test('an unavailable, redirected or truncated model is retried once without using the failed cache entry', async t => {
  for (const bad of [new Response(null, {status:503}), new Response('<html>Sign in</html>'), new Response(glb.subarray(0,64))]) {
    const request = t.mock.method(globalThis, 'fetch', async (_url, {cache}) =>
      cache === 'reload' ? new Response(model) : bad);
    assert.deepEqual(Buffer.from(await loadModel()), glb);
    assert.equal(request.mock.callCount(), 2);
    request.mock.restore();
  }
});

test('a permanent failure is bounded and an aborted portrait never retries', async t => {
  const request = t.mock.method(globalThis, 'fetch', async (_, {signal}) => {
    signal?.throwIfAborted();
    throw new TypeError('offline');
  });
  await assert.rejects(loadModel(), /offline/);
  assert.equal(request.mock.callCount(), 2);
  await assert.rejects(loadModel(AbortSignal.abort()), {name:'AbortError'});
  assert.equal(request.mock.callCount(), 3);
});
