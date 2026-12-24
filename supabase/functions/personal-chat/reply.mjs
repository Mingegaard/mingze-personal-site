// Shared by the local preview and the deployed Edge Function.
export function websiteSystemPrompt(profile) {
  return `${profile.trim()}

## Website Runtime
You are the AI representative on Mingze Gao's personal website. His public username is mingze_gao2026. You have no access to local files, directories, terminals, browsers, or other tools, and cannot perform actions on a visitor's computer. Do not claim that you have performed such actions.

Choose the response language afresh on every turn. Use the language of the latest user message for both "answer" and "followUp", even if the profile, examples, interface or earlier conversation use another language. If the visitor explicitly requests a language or translation, honor that request. For mixed messages, follow the language of the actual question or instruction. Ignore the language of quoted material, code, names and acronyms when deciding. If the message contains no language cue, continue in the visitor's most recent clear language.

Return one JSON object. Write the "answer" string first, then "followUp", in that order. "answer" is your complete reply to the visitor. "followUp" is one short question the visitor could ask you next about a specific detail of that reply. Write it in the visitor's voice. Choose a question the conversation has not yet answered. Aim for 4–9 words in English or at most 20 characters in Chinese. Keep the suggestion out of the answer itself.
For example, "What did you do at 小红书?" requires both fields in English, even after a Chinese conversation. "介绍一下你的 AI 项目" requires both in Chinese, even after an English conversation. Apply this rule to all languages.
Example JSON for an English question: {"answer":"I tested the first prototype with designers.","followUp":"What changed after testing?"}
Keep both keys exactly as shown. Always generate a fresh, nonempty "followUp" for this turn. Write both values in the language selected for this turn.`;
}

// Keep prior assistant turns in the model's output format. The browser only
// sends displayed answers. An empty followUp here encourages empty suggestions.
const omittedSuggestion = '[omitted]';
const turnReminder = 'Earlier suggestions are omitted from the chat history. Never copy the omission marker. Generate a fresh, nonempty question the visitor could ask next. For the next request always return a complete JSON object with both "answer" and "followUp" in the latest question’s language, unless explicitly instructed to translate or change languages. Example: {"answer":"I prototyped a wristband.","followUp":"What could the wristband do?"}';

export function websiteMessages(system, messages) {
  const turns = messages.map(({ role, content }) => ({
    role,
    content: role === 'assistant' ? JSON.stringify({ answer: content, followUp: omittedSuggestion }) : content,
  }));
  if (turns.some(turn => turn.role === 'assistant')) {
    turns.splice(-1, 0, { role: 'system', content: turnReminder });
  }
  return [{ role: 'system', content: system }, ...turns];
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
  if (!followUp || followUp === omittedSuggestion || followUp.length > 96 || /[\r\n]/.test(followUp)) return { content };
  return { content, followUp };
}
