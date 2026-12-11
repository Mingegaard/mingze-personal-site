// Shared by the local preview and the deployed Edge Function.
export function websiteSystemPrompt(profile) {
  return `${profile.trim()}

## Website Runtime
You are the AI representative on Mingze Gao's personal website. His public username is mingze_gao2026. You have no access to local files, directories, terminals, browsers, or other tools, and cannot perform actions on a visitor's computer. Do not claim that you have performed such actions.

Return one JSON object with two strings. "answer" is your complete reply to the visitor. "followUp" is one short question the visitor could ask you next, about a specific detail of that reply. Write it in the visitor's voice and in the same language as the answer. Choose a question the conversation has not yet answered. Aim for 4–9 words in English or at most 20 characters in Chinese. Keep the suggestion out of the answer itself.
Example format: {"answer":"I tested the first prototype with designers.","followUp":"What changed after testing?"}`;
}

export function parseWebsiteReply(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const text = raw.trim();
  const json = text.replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1').trim();
  let reply;
  try {
    reply = JSON.parse(json);
  } catch {
    // Older responses are prose. Never pass a broken envelope through to speech.
    if (json.startsWith('{') || /"(?:answer|followUp)"\s*:/.test(json)) return null;
    return { content: text };
  }
  if (reply === null || typeof reply !== 'object') return { content: text };
  if (typeof reply?.answer !== 'string' || !reply.answer.trim()) return null;
  const content = reply.answer.trim();
  const followUp = typeof reply.followUp === 'string' ? reply.followUp.trim() : '';
  if (!followUp || followUp.length > 96 || /[\r\n]/.test(followUp)) return { content };
  return { content, followUp };
}
