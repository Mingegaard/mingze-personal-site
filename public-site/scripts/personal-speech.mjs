import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { parseEnv } from 'node:util';
import { streamVoice } from '../../supabase/functions/personal-chat/voice-stream.mjs';

// This is the voice selected for the local R2 portrait. Keep it server-side.
const portraitVoice = process.env.MINIMAX_VOICE_ID?.trim();
const privateConfig = new URL('../../.local/minimax.env', import.meta.url);
const credentialDb = new URL('../../.local/site-private/credentials.sqlite', import.meta.url);
let inFlight = 0;

async function voiceKey() {
  if (existsSync(credentialDb)) {
    const db = new DatabaseSync(credentialDb, {readOnly: true});
    try {
      const credential = db.prepare('SELECT api_key FROM provider_credentials WHERE provider = ?').get('minimax');
      if (credential?.api_key) return credential.api_key;
    } finally {
      db.close();
    }
  }
  if (process.env.MINIMAX_API_KEY?.trim()) return process.env.MINIMAX_API_KEY.trim();
  try {
    return parseEnv(await readFile(privateConfig, 'utf8')).MINIMAX_API_KEY?.trim();
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function failure(status, error) {
  return Response.json({error}, {status, headers: {'Cache-Control': 'no-store'}});
}

function serviceError(status, response) {
  const code = response?.base_resp?.status_code;
  const message = String(response?.base_resp?.status_msg || '');
  if (code === 1008 || status === 402) return failure(402, 'voice-balance');
  if (code === 1004 || status === 401 || status === 403) return failure(502, 'voice-auth');
  if ([1002, 1039, 2205].includes(code) || status === 429) return failure(429, 'voice-limit');
  if ([1001, 2201].includes(code) || status === 504) return failure(504, 'timeout');
  if (/voice[\s_-]*(id|not found|does not exist)|音色/i.test(message)) return failure(422, 'voice-unavailable');
  return failure(502, 'voice-upstream');
}

async function readInput(request, maxBytes) {
  if (Number(request.headers.get('content-length')) > maxBytes) return failure(413, 'too-large');
  if (!request.body) return failure(400, 'invalid');
  const chunks = [];
  let byteLength = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        void reader.cancel().catch(() => {});
        return failure(413, 'too-large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return failure(400, 'invalid');
  }
}

export async function speechStatus() {
  return Response.json({configured: Boolean(portraitVoice && await voiceKey())}, {headers: {'Cache-Control': 'no-store'}});
}

export async function streamPortraitReply(text, onChunk, signal) {
  const key = await voiceKey();
  if (!key || !portraitVoice) return {error: 'voice-unconfigured'};
  if (inFlight >= 2) return {error: 'busy'};
  inFlight++;
  try {
    return await streamVoice(text, {key, voice: portraitVoice, fetchImpl: fetch, signal, onChunk});
  } finally {
    inFlight--;
  }
}

export async function synthesizePortraitReply(request) {
  const input = await readInput(request, 64 * 1024);
  if (input instanceof Response) return input;
  const text = input?.text;
  if (typeof text !== 'string' || !text.trim()) return failure(400, 'invalid');
  if (text.length > 8000) return failure(413, 'too-large');
  const key = await voiceKey();
  if (!key || !portraitVoice) return failure(503, 'voice-unconfigured');
  if (inFlight >= 2) return failure(429, 'busy');
  inFlight++;
  const timeout = AbortSignal.timeout(60_000);
  try {
    const result = await fetch('https://api.minimax.cn/v1/t2a_v2', {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([request.signal, timeout]),
      headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        model: 'speech-2.8-hd', text: text.trim(), stream: false, output_format: 'hex',
        voice_setting: {voice_id: portraitVoice, speed: 1.3, vol: 1, pitch: 0},
        audio_setting: {format: 'mp3', sample_rate: 32000, bitrate: 128000, channel: 1},
      }),
    });
    const payload = await result.json().catch(() => null);
    if (!result.ok || payload?.base_resp?.status_code !== 0) return serviceError(result.status, payload);
    const hex = payload.data?.audio;
    if (typeof hex !== 'string' || !hex.length || hex.length % 2 || !/^[0-9a-f]+$/i.test(hex)) return failure(502, 'voice-upstream');
    return new Response(Buffer.from(hex, 'hex'), {
      headers: {'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
    });
  } catch {
    return timeout.aborted ? failure(504, 'timeout') : failure(502, 'voice-upstream');
  } finally {
    inFlight--;
  }
}
