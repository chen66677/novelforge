import { chatGuarded, LLMOpts, Msg } from './llm';
import { ROLES, RoleId } from './team';
import { BM25Index, toChunks } from './rag';
import { parseReview, duplicationRate } from './review';
import { parseJournal, journalContext, JournalEntry } from './journal';

export type Stage = 'world' | 'chars' | 'outline' | 'prose' | 'review' | 'journal';

export interface BookState {
  title: string;
  premise: string;
  genre: string;
  world: string;
  chars: string;
  outline: string;
  chapters: { index: number; title: string; text: string }[];
  journal: JournalEntry[];
}

export function emptyBook(title: string, premise: string, genre: string): BookState {
  return { title, premise, genre, world: '', chars: '', outline: '', chapters: [], journal: [] };
}

const STAGE_ROLE: Record<Stage, RoleId> = {
  world: 'planner',
  chars: 'planner',
  outline: 'planner',
  prose: 'writer',
  review: 'reviewer',
  journal: 'journal',
};

export interface StageOut {
  stage: Stage;
  role: RoleId;
  profile: string;
  attempts: number;
  text: string;
}

/** 单阶段调用；prose 阶段带 maxTokens */
export async function runStage(
  stage: Stage,
  ctx: string,
  o: LLMOpts,
  autoUnlock: boolean,
  minWords = 2000,
): Promise<StageOut> {
  const role = STAGE_ROLE[stage];
  const sys = ROLES[role].replace('{{minWords}}', String(minWords));
  const r = await chatGuarded(sys, ctx, o, autoUnlock);
  return { stage, role, profile: r.profile, attempts: r.attempts, text: r.text };
}

export interface ProseResult {
  text: string;
  review: ReturnType<typeof parseReview>;
  rounds: number;
  profile: string;
  attempts: number;
}

/** 写一章：writer → reviewer → 不达标按 fix 重写，最多 3 轮 */
export async function writeChapter(
  book: BookState,
  chapterIndex: number,
  chapterTitle: string,
  o: LLMOpts,
  autoUnlock: boolean,
  minWords = 2000,
  onProgress?: (s: string) => void,
): Promise<ProseResult> {
  const idx = new BM25Index();
  idx.add(toChunks(book.world, 'world'));
  idx.add(toChunks(book.chars, 'chars'));
  idx.add(toChunks(book.outline, 'outline'));
  const prevText = book.chapters.map((c) => c.text).join('\n');
  if (prevText) idx.add(toChunks(prevText.slice(-8000), 'prev'));

  const hits = idx.search(`${chapterTitle} ${book.premise}`, 4);
  const last = book.chapters[book.chapters.length - 1];
  const tail = last ? last.text.slice(-600) : '';
  const jctx = journalContext(book.journal, 3);

  let buffered = '';
  let lastReview: ReturnType<typeof parseReview> | null = null;
  let profile = '';
  let attempts = 0;

  for (let round = 1; round <= 3; round++) {
    onProgress?.(`第${chapterIndex}章 第${round}轮 写作中…`);
    const ctx = [
      `书名：${book.title}　类型：${book.genre}`,
      `核心设定：${book.premise}`,
      `人物：\n${book.chars}`,
      `大纲：\n${book.outline}`,
      hits.length ? `相关设定：\n${hits.map((h) => `[${h.source}] ${h.text}`).join('\n')}` : '',
      jctx ? `前情：\n${jctx}` : '',
      tail ? `上一章结尾：\n${tail}` : '',
      `本章标题：第${chapterIndex}章 ${chapterTitle}`,
      lastReview ? `上一轮评审打分：${JSON.stringify(lastReview.scores)}，整改指令：${lastReview.fix}` : '',
      lastReview ? '按整改指令重写整章，不要只改局部。' : '写完整章。',
    ]
      .filter(Boolean)
      .join('\n\n');

    const w = await runStage('prose', ctx, o, autoUnlock, minWords);
    buffered = w.text;
    profile = w.profile;
    attempts = w.attempts;

    onProgress?.(`第${chapterIndex}章 第${round}轮 评审中…`);
    const rv = await runStage(
      'review',
      `章节正文：\n${buffered}\n\n另外检测到句级重复率：${duplicationRate(buffered)}`,
      o,
      autoUnlock,
    );
    lastReview = parseReview(rv.text, buffered);
    if (lastReview.verdict === 'pass') break;
  }

  return {
    text: buffered,
    review: lastReview!,
    rounds: 3,
    profile,
    attempts,
  };
}

/** 一次性跑完 世界 → 人物 → 大纲 */
export async function buildFoundation(
  book: BookState,
  o: LLMOpts,
  autoUnlock: boolean,
  onProgress?: (s: string) => void,
  chapters = 12,
): Promise<BookState> {
  onProgress?.('生成世界观…');
  const world = await runStage(
    'world',
    `书名：${book.title}\n类型：${book.genre}\n核心设定：${book.premise}\n输出 600 字内的世界观：时代、地点、规则、禁忌、冲突源。`,
    o,
    autoUnlock,
  );
  book.world = world.text;

  onProgress?.('生成人物…');
  const chars = await runStage(
    'chars',
    `类型：${book.genre}\n世界观：\n${book.world}\n输出主角 + 反派 + 2 个配角。每人一行：姓名｜身份｜目标｜弱点｜与主角的张力。`,
    o,
    autoUnlock,
  );
  book.chars = chars.text;

  onProgress?.('生成大纲…');
  const outline = await runStage(
    'outline',
    `书名：${book.title}\n类型：${book.genre}\n设定：${book.premise}\n世界观：\n${book.world}\n人物：\n${book.chars}\n输出 ${chapters} 章大纲，每章一行：「第N章 标题｜冲突点｜结尾钩子」。`,
    o,
    autoUnlock,
  );
  book.outline = outline.text;
  return book;
}

export function parseOutline(outline: string): { title: string }[] {
  return outline
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^第?\s*[\d一二三四五六七八九十]+\s*章/.test(l))
    .map((l) => ({
      title: l.replace(/^第?\s*[\d一二三四五六七八九十]+\s*章\s*/, '').split('｜')[0].trim() || l.slice(0, 20),
    }));
}

export function messages(literals: Msg[]): Msg[] {
  return literals;
}
