// oh-story story-deslop / story-analyze / chinese-novelist 的方法论提炼
import { chatGuarded, LLMOpts } from './llm';
import { ROLES } from './team';

export interface DeslopResult {
  text: string;
  before: number;
  after: number;
  profile: string;
  attempts: number;
}

/** 去 AI 味精修：deslop 角色改稿，保护剧情；返回改后全文 */
export async function deslopChapter(
  text: string,
  bookTitle: string,
  o: LLMOpts,
  autoUnlock: boolean,
): Promise<DeslopResult> {
  const before = text.length;
  const user = [
    `书名：${bookTitle}`,
    '下面是需要去 AI 味的章节正文。逐条清除 AI 句式、水戏与单场机械因果，但剧情、角色名、伏笔、揭露顺序、结局一律不动。',
    '直接输出改后全文，禁止任何解释、前言、列表或 Markdown 标题。',
    '',
    '--- 正文开始 ---',
    text,
    '--- 正文结束 ---',
  ].join('\n');
  const r = await chatGuarded(ROLES.deslop, user, o, autoUnlock);
  const cleaned = r.text.trim();
  return { text: cleaned || text, before, after: cleaned.length, profile: r.profile, attempts: r.attempts };
}

/** 拆文：analyzer 角色输出结构报告 */
export async function analyzeStory(
  text: string,
  platform: string,
  o: LLMOpts,
  autoUnlock: boolean,
): Promise<string> {
  const user = [
    `目标平台：${platform || '未指定'}`,
    '下面是待拆解范文。按故事核、五段节奏、付费卡点、情绪账本、钩子设计、竖屏网感输出结构报告。',
    '--- 范文开始 ---',
    text.slice(0, 30000),
    '--- 范文结束 ---',
  ].join('\n');
  const r = await chatGuarded(ROLES.analyzer, user, o, autoUnlock);
  return r.text;
}

/** 把拆文报告沉淀成可复用的大纲骨架（引导 planner 复用结构而非照抄） */
export async function reportToOutline(
  report: string,
  premise: string,
  chapters: number,
  o: LLMOpts,
  autoUnlock: boolean,
): Promise<string> {
  const user = [
    `新书核心设定：${premise}`,
    '下面是拆文报告。请只借鉴它的结构与节奏（五段节奏、卡点、钩子、爽虐配比），换成新书的设定与人物，' +
      `输出恰好 ${chapters} 章大纲，每行：「第N章 标题｜冲突点｜结尾钩子」，N 从 1 到 ${chapters}，不要前言与解释。`,
    '--- 拆文报告 ---',
    report.slice(0, 20000),
    '--- 报告结束 ---',
  ].join('\n');
  const r = await chatGuarded(ROLES.planner, user, o, autoUnlock);
  return r.text;
}
