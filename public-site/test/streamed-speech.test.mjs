import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechPlayer } from '../src/streamed-speech.js';
import { createChatStore } from '../../personal-ocean/src/chat-store.js';

// Test only scheduling, byte conversion and UI events with a mock device.
const packet = '0080ff7f'.repeat(1200);

function setup(t) {
  const events = [], sources = [], poses = [], workers = [];
  const controller = new AbortController();
  const output = {};
  let frame;
  globalThis.window = new EventTarget();
  globalThis.requestAnimationFrame = fn => { frame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  window.addEventListener('mingze:speaking', e => events.push(e.detail.active));
  window.addEventListener('mingze:mouth', e => poses.push(e.detail));
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(message) { this.rate = message.sampleRate; }
    terminate() { this.closed = true; }
  };
  t.after(() => {
    controller.abort();
    for (const name of ['window','Worker','requestAnimationFrame','cancelAnimationFrame']) delete globalThis[name];
  });
  const context = Object.assign(new EventTarget(), {
    currentTime: 5, state: 'running',
    createBuffer(channels, size, rate) {
      assert.equal(channels, 1);
      assert.equal(rate, 24000);
      const samples = new Float32Array(size);
      return {duration:size / rate, getChannelData: () => samples};
    },
    createBufferSource() {
      const node = {
        connect(to) { assert.equal(to, output); },
        start(when) { this.when = when; events.push('source'); },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; }
      };
      sources.push(node);
      return node;
    },
  });
  const player = createSpeechPlayer({
    context, output, signal: controller.signal,
    onStart: () => events.push('reveal'), onEnd: () => events.push('done'),
    onError: e => events.push(e.message),
  });
  return {player, context, controller, events, sources, poses, workers, tick: time => {context.currentTime = time; frame();}};
}

test('stream begins before EOF, spans packet boundaries and uses one audio clock for text and lips', t => {
  const {player, sources, events, poses, workers, tick} = setup(t);
  player.push(packet.slice(0, 2));
  assert.deepEqual(events, []);
  player.push(packet.slice(2));
  assert.deepEqual(events, ['source',true,'reveal']);
  assert.equal(sources[0].when, 5);
  assert.deepEqual([...sources[0].buffer.getChannelData(0).slice(0,2)], [-1,32767/32768]);
  assert.ok(poses.at(-1).open > 0);
  assert.equal(workers[0].rate, 11025);
  workers[0].onmessage({data:[{open:0,round:0,spread:0}, {open:.4,round:0,spread:.2}, {open:.4,round:0,spread:.2}]});
  tick(5.05);
  assert.equal(poses.at(-1).spread, .2);
  player.push(packet);
  assert.equal(sources[1].when, 5.1);
  player.finish();
  sources[0].onended();
  assert.equal(events.at(-1), 'source');
  sources[1].onended();
  player.finish();
  player.push(packet);
  assert.deepEqual(events,['source',true,'reveal','source',false,'done']);
  assert.equal(poses.at(-1).open, 0);
  assert.ok(workers[0].closed);
});

test('network stall before EOF does not end the job or cause a second reveal', t => {
  const {player, events, sources, tick} = setup(t);
  player.push(packet);
  sources[0].onended();
  tick(6);
  player.push('0000');
  player.finish();
  assert.equal(sources[1].when, 6);
  sources[1].onended();
  assert.deepEqual(events,['source',true,'reveal','source',false,'done']);
});

test('cancel stops scheduled clips, discards partial buffers and suppresses completion', t => {
  const {player, events, sources, controller} = setup(t);
  player.push(packet);
  player.push(packet);
  player.push('0000');
  controller.abort();
  player.finish();
  assert.ok(sources.every(s => s.stopped && s.disconnected && !s.onended));
  assert.deepEqual(events,['source',true,'reveal','source',false]);
});

for (const invalid of [null,'00','zzzz','']) {
  test('rejects empty, truncated or invalid packets once: '+String(invalid), t => {
    const {player,events} = setup(t);
    if (invalid !== null) player.push(invalid);
    player.finish();
    player.push(packet);
    player.finish();
    assert.deepEqual(events,['invalid-pcm']);
  });
}

test('blocked context never reveals early or leaves active sources', t => {
  const {context, player, events} = setup(t);
  context.state = 'suspended';
  player.push(packet);
  player.finish();
  assert.deepEqual(events,['playback-blocked']);
});

test('a follow-up can interrupt the silent mouth animation after a voice failure', async t => {
  setup(t);
  globalThis.document = new EventTarget();
  t.after(() => { delete globalThis.document; });
  window.AudioContext = class {
    state = 'running';
    createGain() { return {gain:{}, connect(){}}; }
    async close() {}
  };
  const {bindAvatarReplies} = await import('../src/useAvatarSpeech.js');
  const store = createChatStore({requestChat: async ({onAnswer, onSpeech, speechStream}) => {
    assert.equal(speechStream, true);
    const reply = {content:'Still here.'};
    onAnswer(reply);
    onSpeech({error:'voice-unavailable'});
    return reply;
  }});
  const binding = bindAvatarReplies(store, true, () => {});
  try {
    for (const question of ['Hello', 'Are you there?']) {
      store.draft(question);
      await store.send();
      assert.equal(store.getSnapshot().busy, false);
    }
    assert.deepEqual(store.getSnapshot().chats[0].messages.map(m => m.content),
      ['Hello', 'Still here.', 'Are you there?', 'Still here.']);
  } finally {
    binding.dispose();
    store.dispose();
  }
});
