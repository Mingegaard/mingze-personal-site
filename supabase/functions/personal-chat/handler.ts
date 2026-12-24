import { ApiError, cors, failure, json, readJson, visitorHash, requestHash } from '../_shared/http.ts';
import type { Env, Rpc } from '../_shared/http.ts';
import { parseWebsiteReply, websiteMessages, websiteSystemPrompt } from './reply.mjs';
import { streamReply } from './stream-response.mjs';
import { speakAnswer } from './speech.ts';
import { streamVoice } from './voice-stream.mjs';

const API_URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-flash';
const LEGACY_MODEL = 'deepseek-v4-flash';
const efforts = ['off', 'low', 'medium', 'high', 'max'];
const usageFields = ['prompt_tokens', 'completion_tokens', 'total_tokens', 'prompt_cache_hit_tokens', 'prompt_cache_miss_tokens'];
function publicUsage(raw: Record<string, number> = {}) {
  const usage = Object.fromEntries(usageFields
    .filter(field => Number.isSafeInteger(raw?.[field]) && raw[field] >= 0)
    .map(field => [field, raw[field]]));
  return Object.keys(usage).length ? {usage} : {};
}
const boundedSetting = (env: Env, name: string, fallback: number, max: number) => {
  const value = Number(env(name) ?? fallback);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : fallback;
};

export function createChatHandler({ env, rpc, profile, fetchImpl = fetch }: { env: Env; rpc: Rpc; profile: string; fetchImpl?: typeof fetch }) {
  const system = websiteSystemPrompt(profile);
  return async (request: Request): Promise<Response> => {
    let headers: Record<string, string> = {}, reservation: string | undefined, upstreamSignal: AbortSignal | undefined;
    let streaming = false;
    async function finish() {
      if (!reservation) return;
      try { await rpc('site_finish_ai_request', { p_id: reservation }); }
      catch { /* The short SQL lease expires automatically; reservations remain counted. */ }
    }
    try {
      headers = cors(request, env);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (request.method === 'GET' && new URL(request.url).searchParams.get('action') === 'speech-status') {
        return json({ configured: Boolean(env('MINIMAX_API_KEY')?.trim() && env('MINIMAX_VOICE_ID')?.trim()) }, headers);
      }
      if (request.method !== 'POST') throw new ApiError(405, 'method');
      const input = await readJson(request, 80000);
      const requestedModel = input?.model ?? MODEL, requestedEffort = input?.reasoningEffort ?? 'medium';
      if (![MODEL, LEGACY_MODEL].includes(requestedModel) || !efforts.includes(requestedEffort)) throw new ApiError(400, 'invalid-selection');
      const messages = input?.messages;
      if (!Array.isArray(messages) || messages.length === 0 || messages.length > 24 || messages.at(-1)?.role !== 'user'
        || messages.some(message => !message || !['user', 'assistant'].includes(message.role)
          || typeof message.content !== 'string' || !message.content.trim() || message.content.length > 8000)
        || messages.reduce((sum, message) => sum + message.content.length, 0) > 50000) throw new ApiError(400, 'invalid');
      const key = env('PERSONAL_DEEPSEEK_API_KEY');
      if (!key || !profile.trim()) throw new ApiError(503, 'unconfigured');
      // Reasoning is temporarily disabled for all valid UI choices to contain costs.
      const maxTokens = 1024;
      const upstreamMessages = websiteMessages(system, messages);
      // Conservative reservation covers UTF-8 input bytes plus output cap; never refunded
      // after an upstream attempt, even on timeout, so retries cannot evade daily limits.
      const budget = new TextEncoder().encode(JSON.stringify(upstreamMessages)).length + maxTokens + 1024;
      reservation = await rpc('site_reserve_ai_request', {
        p_token_hash: await visitorHash(request), p_request_hash: await requestHash(request, env),
        p_reserved_tokens: budget,
        p_daily_requests: boundedSetting(env, 'AI_DAILY_REQUEST_LIMIT', 50, 500),
        p_daily_tokens: boundedSetting(env, 'AI_DAILY_TOKEN_LIMIT', 500000, 2000000),
      });
      const stream = input.stream === true;
      const abort = new AbortController();
      const client = AbortSignal.any([request.signal, abort.signal]);
      upstreamSignal = AbortSignal.any([client, AbortSignal.timeout(110000)]);
      const upstream = await fetchImpl(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        signal: upstreamSignal,
        body: JSON.stringify({ model: MODEL, stream, max_tokens: maxTokens,
          thinking: { type: 'disabled' }, response_format: { type: 'json_object' }, messages: upstreamMessages }),
      });
      if (!upstream.ok) throw new ApiError(502, upstream.status === 402 ? 'balance' : 'upstream');
      if (stream) {
        const pcm = input.speech === true && input.speechStream === true;
        const response = streamReply(upstream, {
          headers, abort, finish, usage: publicUsage,
          voice: input.speech === true && !pcm ? (text: string) => speakAnswer(text, env, fetchImpl, client) : undefined,
          voiceStream: pcm ? (text: string, onChunk: (hex: string) => void) => streamVoice(text, {
            key: env('MINIMAX_API_KEY')?.trim(), voice: env('MINIMAX_VOICE_ID')?.trim(),
            signal: client, fetchImpl, onChunk,
          }) : undefined,
        });
        streaming = true;
        return response;
      }
      const result = await upstream.json();
      const reply = parseWebsiteReply(result?.choices?.[0]?.message?.content);
      if (!reply) throw new ApiError(502, 'upstream');
      const speech = input.speech === true && !request.signal.aborted
        ? await speakAnswer(reply.content, env, fetchImpl, request.signal) : undefined;
      return json({ ...reply, speech, ...publicUsage(result?.usage) }, headers);
    } catch (error) {
      if (!(error instanceof ApiError) && upstreamSignal) {
        if (request.signal.aborted) error = new ApiError(499, 'cancelled');
        else if (upstreamSignal.reason?.name === 'TimeoutError' || (error instanceof Error && error.name === 'TimeoutError')) {
          error = new ApiError(504, 'timeout');
        } else if (error instanceof TypeError || (error instanceof Error && error.name === 'NetworkError')) {
          error = new ApiError(502, 'upstream-unreachable');
        } else error = new ApiError(502, 'upstream');
      }
      return failure(error, headers);
    }
    finally {
      if (!streaming) await finish();
    }
  };
}
