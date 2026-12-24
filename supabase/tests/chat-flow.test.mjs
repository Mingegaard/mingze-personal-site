import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatHandler} from '../functions/personal-chat/handler.ts';
import {createGuestbookApi} from '../../personal-ocean/src/guestbook-api.js';
import {createChatStore} from '../../personal-ocean/src/chat-store.js';

const encoder = new TextEncoder();
const frame = content => encoder.encode('data: ' + JSON.stringify({choices:[{delta:{content}}]}) + '\n\n');
const done = encoder.encode('data: [DONE]\n\n');

// Exercise the real store, credential flow, HTTP framing and Edge Function without external calls.
function setup(t, startSpeech) {
  const steps = [], spoken = [];
  const model = Promise.withResolvers(), audio = Promise.withResolvers();
  const handler = createChatHandler({
    profile:'test', env:k=>({REQUEST_HASH_SALT:'s'.repeat(32),PERSONAL_DEEPSEEK_API_KEY:'mock',
      MINIMAX_API_KEY:'mock', MINIMAX_VOICE_ID:'mock'})[k],
    rpc:async name=>{steps.push(name);return 'reservation';},
    fetchImpl:async (url,{body,signal})=>{
      const data = JSON.parse(body);
      if (url.includes('minimax')) {
        steps.push('voice');
        assert.equal(data.text,'已发表。');
        return audio.promise;
      }
      assert.equal(data.stream,true);
      steps.push('model');
      const bodyStream = new ReadableStream({start(c){
        signal.addEventListener('abort',()=>c.error(signal.reason));
        model.resolve(c);
      }});
      return new Response(bodyStream,{headers:{'Content-Type':'text/event-stream'}});
    },
  });
  const api = createGuestbookApi({url:'https://example.invalid',publishableKey:'test',fetchImpl:async(url,options)=>{
    if(url.endsWith('guestbook'))return Response.json({token:'a'.repeat(64),visitor:{id:'test'}});
    const req = new Request(url,options);
    req.headers.set('CF-Connecting-IP','192.0.2.1');
    return handler(req);
  }});
  const store=createChatStore({requestChat:api.requestChat});
  t.after(()=>store.dispose());
  store.presentNewRepliesWith((content,started,clip)=>{spoken.push([content,clip]);started();},()=>true,startSpeech);
  store.draft('发表了吗？');
  const sending = store.send();
  function waitFor(predicate) {
    return new Promise(resolve=>{
      const check=()=>{if(predicate(store.getSnapshot())){off();resolve();}};
      const off=store.subscribe(check);
      check();
    });
  }
  return {steps,spoken,model:model.promise,audio,store,sending,waitFor};
}

test('streaming speech holds text and hints until playback, then releases both before EOF', {timeout:3000}, async t=>{
  const first = Promise.withResolvers(), waiting = Promise.withResolvers();
  const packets = [];
  let start, voiceController;
  const {model,audio,store,sending,steps,spoken}=setup(t,(text,reveal)=>{
    start=reveal;
    waiting.resolve(text);
    return packet=>{packets.push(packet);first.resolve();};
  });
  const upstream=await model;
  upstream.enqueue(frame('{"answer":"已发'));
  upstream.enqueue(frame('表。","followUp":"哪一年？"}'));
  upstream.enqueue(done);
  assert.equal(await waiting.promise,'已发表。');
  const pcm = new ReadableStream({start(c){
    voiceController=c;
    c.enqueue(encoder.encode('data: {"data":{"status":1,"audio":"0102"}}\n\n'));
  }});
  audio.resolve(new Response(pcm,{headers:{'Content-Type':'text/event-stream'}}));
  await first.promise;
  assert.equal(store.getSnapshot().busy,true);
  assert.equal(store.getStreamText(),'');
  assert.equal(store.getSnapshot().chats[0].messages.length,1);
  store.draft('下一句');
  start();
  assert.equal(store.getSnapshot().busy,false);
  assert.equal(store.getDraft(),'下一句');
  assert.deepEqual(store.getSnapshot().chats[0].messages[1],{role:'assistant',content:'已发表。',followUp:'哪一年？'});
  assert.deepEqual(steps,['site_reserve_ai_request','model','voice']);
  voiceController.enqueue(encoder.encode('data: {"data":{"status":2}}\n\n'));
  await sending;
  start();
  assert.equal(store.getSnapshot().chats[0].messages.length,2);
  assert.deepEqual(packets,[{pcmHex:'0102'},{done:true}]);
  assert.equal(steps.at(-1),'site_finish_ai_request');
  assert.deepEqual(spoken,[]);
  assert.doesNotMatch(JSON.stringify(store.getSnapshot()),/pcmHex|audioHex/);
});

test('legacy speech commits the answer and hint before the full MP3 arrives', {timeout:3000}, async t=>{
  const {steps,spoken,model,audio,store,sending,waitFor}=setup(t);
  const upstream=await model;
  upstream.enqueue(frame('{"answer":"已发'));
  await waitFor(s=>s.streamText==='已发');
  assert.equal(store.getSnapshot().chats[0].messages.length,1);
  assert.deepEqual(steps,['site_reserve_ai_request','model']);
  upstream.enqueue(frame('表。","followUp":"哪一年？"}'));
  upstream.enqueue(done);
  await waitFor(s=>!s.busy);
  const s=store.getSnapshot();
  assert.equal(s.streamText,'');
  assert.equal(s.chats[0].messages.length,2);
  assert.deepEqual(s.chats[0].messages[1],{role:'assistant',content:'已发表。',followUp:'哪一年？'});
  assert.equal(spoken.length,0);
  store.draft('下一条');
  audio.resolve(Response.json({data:{audio:'0011'},base_resp:{status_code:0}}));
  await sending;
  assert.deepEqual(steps,['site_reserve_ai_request','model','voice','site_finish_ai_request']);
  assert.deepEqual(spoken,[['已发表。',{audioHex:'0011'}]]);
  assert.equal(store.getSnapshot().draft,'下一条');
  assert.doesNotMatch(JSON.stringify(store.getSnapshot()),/audioHex/);
});

test('switching conversations discards transient text and ends the old stream', {timeout:3000}, async t=>{
  const {model,store,sending,waitFor,steps,spoken}=setup(t);
  const upstream=await model;
  upstream.enqueue(frame('{"answer":"临时'));
  await waitFor(s=>s.streamText==='临时');
  store.newChat();
  store.draft('保留新会话');
  await sending;
  assert.equal(store.getSnapshot().streamText,'');
  assert.equal(store.getSnapshot().draft,'保留新会话');
  assert.equal(store.getSnapshot().chats[0].messages.length,1);
  assert.deepEqual(steps,['site_reserve_ai_request','model','site_finish_ai_request']);
  assert.deepEqual(spoken,[]);
});

test('a broken response does not persist a partial reply or trigger speech or another paid call', {timeout:3000}, async t=>{
  const {model,store,sending,steps}=setup(t);
  const upstream=await model;
  upstream.enqueue(frame('{"answer":"临时'));
  upstream.close();
  await sending;
  const s=store.getSnapshot();
  assert.equal(s.streamText,'');
  assert.equal(s.draft,'发表了吗？');
  assert.equal(s.error,'upstream');
  assert.equal(s.chats[0].messages.length,1);
  assert.deepEqual(steps,['site_reserve_ai_request','model','site_finish_ai_request']);
});
