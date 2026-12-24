import assert from 'node:assert/strict';
import test from 'node:test';
import {createChatHandler} from '../functions/personal-chat/handler.ts';
import {streamVoice} from '../functions/personal-chat/voice-stream.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const frame = (status, audio) => 'data: ' + JSON.stringify({
  data:{status, audio}, base_resp:{status_code:0}, trace_id:'内部',
}) + '\r\n\r\n';
const options = {key:'test-key', voice:'test-voice'};
const answer = {answer:'**Hi** [there](https://example.invalid)!', followUp:'What next?'};

async function chat(input = {}) {
  const steps = [];
  let upstream;
  const stream = new ReadableStream({start(c) { upstream = c; }});
  const finished = Promise.withResolvers();
  const fixture = {steps, upstream, finished:finished.promise};
  const handler = createChatHandler({
    profile:'sample',
    env:name=>({
      REQUEST_HASH_SALT:'s'.repeat(32), PERSONAL_DEEPSEEK_API_KEY:'mock',
      MINIMAX_API_KEY:options.key, MINIMAX_VOICE_ID:options.voice,
    })[name],
    rpc:async name=>{
      steps.push(name);
      if (name === 'site_finish_ai_request') finished.resolve();
      return 'reservation';
    },
    fetchImpl:async (url, init)=>{
      if (url.includes('api.deepseek.com')) {
        steps.push('model');
        return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
      }
      steps.push('voice');
      fixture.request = init;
      return new Response(stream, {headers:{'Content-Type':'text/event-stream'}});
    },
  });
  const response = await handler(new Request('https://example.invalid/personal-chat', {
    method:'POST', headers:{'X-Visitor-Token':'a'.repeat(64), 'CF-Connecting-IP':'192.0.2.1'},
    body:JSON.stringify({messages:[{role:'user',content:'Hi'}],
      stream:true, speech:true, speechStream:true, voice_setting:{voice_id:'ignored'}, ...input}),
  }));
  assert.equal(response.status,200);
  const reader = response.body.getReader();
  fixture.next = async () => {
    const {value, done} = await reader.read();
    return done ? null : JSON.parse(decoder.decode(value).slice(5));
  };
  fixture.cancel = () => reader.cancel();
  return fixture;
}

test('one voice request on the original lease streams before completion, without replaying status 2', {timeout:3000}, async () => {
  const c = await chat();
  assert.deepEqual(await c.next(), {delta:answer.answer});
  assert.deepEqual(await c.next(), {answer:{content:answer.answer,followUp:answer.followUp}});
  const payload = JSON.parse(c.request.body);
  assert.equal(payload.text, 'Hi there!');
  assert.equal(payload.stream, true);
  assert.equal(payload.stream_options.exclude_aggregated_audio, true);
  assert.equal(payload.model, 'speech-2.8-hd');
  assert.equal(payload.voice_setting.voice_id, options.voice);
  assert.equal(payload.voice_setting.speed, 1.3);
  assert.deepEqual(payload.audio_setting, {format:'pcm',sample_rate:24000,channel:1});
  const bytes = encoder.encode(': heartbeat\r\n' + frame(1,'aa'));
  for (const byte of bytes) c.upstream.enqueue(Uint8Array.of(byte));
  assert.deepEqual(await c.next(), {speech:{pcmHex:'aa'}});
  assert.deepEqual(c.steps, ['site_reserve_ai_request','model','voice']);
  c.upstream.enqueue(encoder.encode(frame(1,'bbccdd') + frame(2,'aabbccdd')));
  assert.deepEqual(await c.next(), {speech:{pcmHex:'bbccdd'}});
  assert.deepEqual(await c.next(), {speech:{done:true}});
  assert.equal(await c.next(), null);
  assert.deepEqual(c.steps, ['site_reserve_ai_request','model','voice','site_finish_ai_request']);
});

test('cancelling a pending voice read promptly releases the lease', {timeout:3000}, async () => {
  const c = await chat();
  await c.next();
  await c.next();
  await c.cancel();
  await c.finished;
  assert.equal(c.request.signal.aborted,true);
  assert.deepEqual(c.steps, ['site_reserve_ai_request','model','voice','site_finish_ai_request']);
});

test('speechStream alone never enables voice, and legacy clients receive MP3', async () => {
  const muted = await chat({speech:false});
  await muted.next();
  await muted.next();
  assert.equal(await muted.next(), null);
  assert.deepEqual(muted.steps,['site_reserve_ai_request','model','site_finish_ai_request']);
  const legacy = await chat({speechStream:'true'});
  await legacy.next();
  await legacy.next();
  const payload = JSON.parse(legacy.request.body);
  assert.equal(payload.stream,false);
  assert.equal(payload.audio_setting.format,'mp3');
  legacy.upstream.enqueue(encoder.encode(JSON.stringify({base_resp:{status_code:0},data:{audio:'0011'}})));
  legacy.upstream.close();
  assert.deepEqual(await legacy.next(), {speech:{audioHex:'0011'}});
  assert.equal(await legacy.next(),null);
});

test('malformed packets, truncation, upstream failures and invalid samples do not leak provider data', async () => {
  for (const [body, status, error] of [
    ['data: {not-json}\n',200,'voice-upstream'],
    [frame(1,'00ff'),200,'voice-upstream'],
    [frame(1,'xyz') + frame(2),200,'voice-upstream'],
    [frame(1,'ff') + frame(2),200,'voice-upstream'],
    [frame(2),200,'voice-upstream'],
    [frame(1,'aa'.repeat(1_000_000)),200,'voice-upstream'],
    ['{"base_resp":{"status_code":1008,"status_msg":"sensitive"}}',200,'voice-balance'],
    ['sensitive',401,'voice-auth'],
    ['sensitive',429,'voice-limit'],
  ]) {
    const result = await streamVoice('Hi', {...options, fetchImpl:async()=>new Response(body,{status}), onChunk(){}});
    assert.deepEqual(result,{error});
  }
});

test('speech service errors preserve the answer and never cause another call', async () => {
  const c = await chat();
  await c.next();
  assert.equal((await c.next()).answer.content,answer.answer);
  c.upstream.enqueue(encoder.encode('data: {"base_resp":{"status_code":1004,"status_msg":"sensitive"}}\n\n'));
  assert.deepEqual(await c.next(), {speech:{error:'voice-auth'}});
  assert.equal(await c.next(), null);
  assert.deepEqual(c.steps,['site_reserve_ai_request','model','voice','site_finish_ai_request']);
});
