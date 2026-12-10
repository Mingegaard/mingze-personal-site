import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { prepareSpeechClip, followSpeech } from './speech-mouth.js';

const AudioEngine = window.AudioContext || window.webkitAudioContext;
const supported = !!(AudioEngine && (window.OfflineAudioContext || window.webkitOfflineAudioContext));
const idle = {status: 'idle', error: null};
const serverErrors = new Set(['voice-unconfigured', 'voice-auth', 'voice-balance', 'voice-limit',
  'voice-unavailable', 'voice-upstream', 'busy', 'timeout']);

function speechChunks(text) {
  let rest = text.replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__/g, '').trim();
  const parts = [];
  while (rest) {
    const first = parts.length === 0;
    if (rest.length <= (first ? 140 : 350)) { parts.push(rest); break; }
    const limit = Math.min(first ? 90 : 350, rest.length - 32);
    const minimum = first ? 32 : Math.floor(limit / 3);
    const prefix = rest.slice(0, limit + 1);
    const endings = pattern => Array.from(prefix.matchAll(pattern), match => match.index + match[0].length)
      .filter(end => end >= minimum && end <= limit);
    const sentenceEnds = endings(/(?:[。！？!?]+|\.(?=[\s"'”’])|\n+)["'”’」』】）)]*/gu);
    let end = (first ? sentenceEnds[0] : sentenceEnds.at(-1)) ??
      endings(/[，,；;：:、]/gu).at(-1) ?? endings(/\s+/gu).at(-1);
    if (end === undefined) {
      end = /[\uD800-\uDBFF]/u.test(rest[limit - 1]) ? limit - 1 : limit;
    }
    parts.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trimStart();
  }
  return parts.filter(Boolean);
}

async function loadClip(text, context, signal) {
  const response = await fetch('/api/personal-speech', {
    method: 'POST', signal, credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', Accept: 'audio/mpeg'},
    body: JSON.stringify({text}),
  }).catch(error => { throw signal.aborted ? error : new Error('voice-upstream'); });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const code = serverErrors.has(body?.error) ? body.error :
      [404, 405].includes(response.status) ? 'voice-unconfigured' : 'voice-upstream';
    throw new Error(code);
  }
  if (!response.headers.get('content-type')?.startsWith('audio/')) throw new Error('voice-unconfigured');
  const bytes = await response.arrayBuffer();
  const [poses, buffer] = await Promise.all([
    prepareSpeechClip(bytes.slice(0), signal), context.decodeAudioData(bytes),
  ]);
  signal.throwIfAborted();
  return {buffer, poses};
}

function playClip(context, output, clip, signal, onStart) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const source = context.createBufferSource();
    source.buffer = clip.buffer;
    source.connect(output);
    const started = context.currentTime;
    let closeMouth;
    function finish(error) {
      source.onended = null;
      signal.removeEventListener('abort', abort);
      context.removeEventListener('statechange', checkPlayback);
      if (error) source.stop();
      source.disconnect();
      closeMouth?.();
      window.dispatchEvent(new CustomEvent('mingze:speaking', {detail: {active: false}}));
      if (error) reject(error); else resolve();
    }
    const abort = () => finish(signal.reason);
    const checkPlayback = () => { if (context.state !== 'running') finish(new Error('playback-blocked')); };
    source.onended = () => finish();
    source.start(started);
    signal.addEventListener('abort', abort, {once: true});
    context.addEventListener('statechange', checkPlayback);
    window.dispatchEvent(new CustomEvent('mingze:speaking', {detail: {active: true}}));
    closeMouth = followSpeech(clip.poses, () => context.currentTime - started);
    onStart();
  });
}

export function bindAvatarReplies(store, soundOn, report) {
  let previous = store.getSnapshot();
  let context, output, resume, current = null;

  // Called synchronously from the actual Send or Retry gesture for Safari/iOS.
  function prime() {
    try {
      if (!context || context.state === 'closed') {
        context = new AudioEngine();
        output = context.createGain();
        output.gain.value = soundOn ? 1 : 0;
        output.connect(context.destination);
      }
      if (context.state !== 'running') resume = context.resume().catch(() => {});
    } catch { /* The player presents its error alongside the text reply. */ }
  }
  function stop() {
    const old = current;
    current = null;
    old?.controller.abort();
    old?.reveal();
    report(idle);
  }
  async function read(job) {
    const {signal} = job.controller;
    try {
      if (!context) throw new Error('playback-blocked');
      if (context.state !== 'running' && resume) {
        let timer;
        try { await Promise.race([resume, new Promise(resolve => { timer = setTimeout(resolve, 1000); })]); }
        finally { clearTimeout(timer); }
      }
      signal.throwIfAborted();
      if (context.state !== 'running') throw new Error('playback-blocked');
      const load = index => loadClip(job.parts[index], context, signal).then(clip => ({clip}), error => ({error}));
      while (job.index < job.parts.length) {
        signal.throwIfAborted();
        if (!job.clip) {
          // The message list already indicates the initial wait. Later gaps
          // and retries use the status beside the playback control.
          report({status: store.getSnapshot().pendingReply ? 'preparing' : 'loading', error: null});
          const result = await (job.next || load(job.index));
          job.next = null;
          if (result.error) throw result.error;
          job.clip = result.clip;
        }
        signal.throwIfAborted();
        if (context.state !== 'running') throw new Error('playback-blocked');
        const playing = playClip(context, output, job.clip, signal, () => {
          if (job.index === 0) job.reveal();
          report({status: 'playing', error: null});
        });
        // One segment ahead keeps normal sentence breaks short and bounds memory.
        if (!job.next && job.index + 1 < job.parts.length) job.next = load(job.index + 1);
        await playing;
        job.index++;
        job.clip = null;
      }
      if (current === job) { current = null; report(idle); }
    } catch (error) {
      if (current !== job || signal.aborted) return;
      job.reveal();
      job.failed = true;
      const code = error.message === 'playback-blocked' || serverErrors.has(error.message) ? error.message : 'playback-failed';
      report({status: 'error', error: code});
    }
  }
  function presentReply(text, reveal) {
    const parts = speechChunks(text);
    if (document.hidden || !parts.length) { reveal(); return; }
    current = {parts, index: 0, reveal, controller: new AbortController()};
    void read(current);
  }
  const detachPresenter = store.presentNewRepliesWith(presentReply);
  if (previous.busy) prime();
  const unsubscribe = store.subscribe(() => {
    const before = previous;
    const after = previous = store.getSnapshot();
    const sending = !before.busy && after.busy;
    if (before.selected !== after.selected || after.projectView || sending) stop();
    if (sending) prime();
  });
  const visibility = () => { if (document.hidden) stop(); };
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', visibility);
  return {
    setSoundOn(value) {
      soundOn = value;
      if (output) output.gain.setValueAtTime(value ? 1 : 0, context.currentTime);
    },
    retry() {
      if (!current?.failed) return;
      current.failed = false;
      prime();
      report({status: 'loading', error: null});
      void read(current);
    },
    dispose() {
      unsubscribe();
      detachPresenter();
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', visibility);
      stop();
      if (context && context.state !== 'closed') void context.close().catch(() => {});
    },
  };
}

export function useAvatarSpeech(store, autoRead, soundOn) {
  const [playback, report] = useState(idle);
  const sound = useRef(soundOn);
  const player = useRef(null);
  const retry = useCallback(() => player.current?.retry(), []);
  useLayoutEffect(() => {
    sound.current = soundOn;
    player.current?.setSoundOn(soundOn);
  }, [soundOn]);
  useLayoutEffect(() => {
    if (!supported || !autoRead) return;
    const binding = bindAvatarReplies(store, sound.current, report);
    player.current = binding;
    return () => { binding.dispose(); player.current = null; };
  }, [store, autoRead]);
  return {supported, ...playback, retry};
}
