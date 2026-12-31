// TV ChroniclerAgent 的精简版：只留「下一章必须接的元素」，别的都是噪声
export interface JournalEntry {
  chapter: number;
  title: string;
  progress: string;
  hooks: string;
  carry: string;
  at: number;
}

export function parseJournal(raw: string, chapter: number, title: string): JournalEntry {
  const lines = raw
    .split('\n')
    .map((l) => l.replace(/^[-*\d.、\s]+/, '').trim())
    .filter(Boolean);
  return {
    chapter,
    title,
    progress: lines[0] ?? '',
    hooks: lines[1] ?? '',
    carry: lines[2] ?? '',
    at: Date.now(),
  };
}

/** 把最近 N 条日志压成给写手看的上下文 */
export function journalContext(entries: JournalEntry[], n = 3): string {
  return entries
    .slice(-n)
    .map((e) => `第${e.chapter}章《${e.title}》：${e.progress}｜伏笔：${e.hooks}｜下章接：${e.carry}`)
    .join('\n');
}
