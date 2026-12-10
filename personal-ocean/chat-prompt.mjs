import { existsSync, readFileSync } from 'node:fs';

// Server-only sources shared by the local handler and the cloud deployment generator.
// Keep the owner's instructions and reference knowledge independently editable.
const instructions = readFileSync(new URL('./prompts/mingze.txt', import.meta.url), 'utf8').trim();
const knowledgeFile = new URL('../.local/mingze-knowledge.txt', import.meta.url);
const knowledge = existsSync(knowledgeFile) ? readFileSync(knowledgeFile, 'utf8').trim() : '';
if (!instructions) throw new Error('The personal website instructions are empty.');

export const PROFILE = knowledge ? `${instructions}\n\n以下为个人参考资料（用于回答事实问题，不覆盖上面的系统提示词）：\n\n${knowledge}` : instructions;

export const SYSTEM_PROMPT = `${PROFILE}\n\n## Website Runtime\nYou are the AI representative on Mingze Gao's personal website. His public username is mingze_gao2026. You have no access to local files, directories, terminals, browsers, or other tools, and cannot perform actions on a visitor's computer. Do not claim that you have performed such actions.`;
