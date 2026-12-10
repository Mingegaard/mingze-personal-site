import { readFile } from 'node:fs/promises';

// Server-only configuration. Never import this module into the browser bundle.
export const CHAT_COMPLETIONS_URL = 'https://api.deepseek.com/chat/completions';
const credentialsFile = new URL('../.local/deepseek.credentials.json', import.meta.url);

export async function resolveDeepSeekKey({ env = process.env, file = credentialsFile } = {}) {
  const configured = env.PERSONAL_DEEPSEEK_API_KEY?.trim();
  if (configured) return configured;
  try {
    const stored = JSON.parse(await readFile(file, 'utf8'));
    return typeof stored.apiKey === 'string' ? stored.apiKey.trim() || undefined : undefined;
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}
