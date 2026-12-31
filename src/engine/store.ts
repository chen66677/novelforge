import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BookState, emptyBook } from './pipeline';

export interface Settings {
  base: string;
  key: string;
  model: string;
  autoUnlock: boolean;
  minWords: number;
  chapters: number;
}

export interface Library {
  current: string;
  books: BookState[];
}

const KEY_SETTINGS = 'nf.settings';
const KEY_LIB = 'nf.library.v2';
const KEY_LEGACY = 'nf.book';

export const defaultSettings: Settings = {
  base: 'https://api.deepseek.com/v1',
  key: '',
  model: 'deepseek-chat',
  autoUnlock: true,
  minWords: 2000,
  chapters: 12,
};

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(KEY_SETTINGS) || '{}') };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY_SETTINGS, JSON.stringify(s));
}

function normalizeBook(raw: Partial<BookState>): BookState {
  const base = emptyBook(raw.title || '未命名', raw.premise || '', raw.genre || '玄幻');
  return {
    ...base,
    ...raw,
    id: raw.id || base.id,
    createdAt: raw.createdAt || base.createdAt,
    updatedAt: raw.updatedAt || base.updatedAt,
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    journal: Array.isArray(raw.journal) ? raw.journal : [],
  };
}

/** 读取书库；旧版单本 nf.book 自动迁移成第一本 */
export function loadLibrary(): Library {
  try {
    const raw = localStorage.getItem(KEY_LIB);
    if (raw) {
      const d = JSON.parse(raw) as Library;
      const books = (d.books || []).map(normalizeBook);
      if (books.length > 0) {
        const current = books.find((b) => b.id === d.current) ? d.current : books[books.length - 1].id;
        return { current, books };
      }
    }
  } catch {
    /* 落到迁移或新建 */
  }
  try {
    const legacy = localStorage.getItem(KEY_LEGACY);
    if (legacy) {
      const b = normalizeBook(JSON.parse(legacy));
      return { current: b.id, books: [b] };
    }
  } catch {
    /* ignore */
  }
  const first = emptyBook('未命名', '', '玄幻');
  return { current: first.id, books: [first] };
}

export function saveLibrary(lib: Library): void {
  localStorage.setItem(KEY_LIB, JSON.stringify(lib));
}

export function bookToMarkdown(b: BookState): string {
  const parts: string[] = [`# ${b.title}`, '', `> ${b.premise}`, ''];
  if (b.world) parts.push('## 世界观', '', b.world, '');
  if (b.chars) parts.push('## 人物', '', b.chars, '');
  if (b.outline) parts.push('## 大纲', '', b.outline, '');
  parts.push('## 正文', '');
  for (const c of b.chapters) {
    parts.push(`### 第${c.index}章 ${c.title}`, '', c.text, '');
  }
  return parts.join('\n');
}

export async function exportBook(b: BookState): Promise<string> {
  const name = `${b.title || 'novel'}.md`;
  const md = bookToMarkdown(b);

  if (Capacitor.isNativePlatform()) {
    const res = await Filesystem.writeFile({
      path: `NovelForge/${name}`,
      data: md,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await Share.share({ title: name, url: res.uri });
    } catch {
      /* 用户取消分享无妨 */
    }
    return res.uri;
  }

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
  return `browser://download/${name}`;
}
