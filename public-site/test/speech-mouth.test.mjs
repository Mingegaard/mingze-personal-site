import assert from 'node:assert/strict';
import test from 'node:test';
import { followText } from '../src/speech-mouth.js';

// Run the animation on a deterministic frame clock without an audio device.
function timeline(t) {
  let time = 0, pending = null;
  const events = [], poses = [];
  t.mock.method(performance, 'now', () => time);
  globalThis.window = new EventTarget();
  globalThis.requestAnimationFrame = fn => { pending = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { pending = null; };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  window.addEventListener('mingze:speaking', e => events.push(e.detail.active));
  window.addEventListener('mingze:mouth', e => poses.push(e.detail));
  return { events, poses, tick(ms) { time += ms; pending?.(); } };
}

test('a silent reply opens the mouth and pauses for punctuation', t => {
  const {events, poses, tick} = timeline(t);
  const controller = new AbortController();
  t.after(() => controller.abort());
  followText('好。Oh!', controller.signal);
  tick(50);
  assert.ok(poses.at(-1).open > 0.2);
  tick(200);
  assert.equal(poses.at(-1).open, 0);
  tick(235);
  assert.ok(poses.at(-1).round > 0);
  controller.abort();
  assert.deepEqual(poses.at(-1), {open: 0, spread: 0, round: 0});
  assert.deepEqual(events, [true, false]);
});

test('a retry stops text motion once and leaves no frame to interrupt audio', t => {
  const {events, poses, tick} = timeline(t);
  const controller = new AbortController();
  const stop = followText('Hello', controller.signal);
  stop();
  const count = poses.length;
  controller.abort();
  tick(80);
  assert.equal(poses.length, count);
  assert.deepEqual(events, [true, false]);
});
