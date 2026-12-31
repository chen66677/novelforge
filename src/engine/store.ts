import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BookState } from './pipeline';

export interface Settings {
  base: string;
  key: string;
  model: string;
  autoUnlock: boolean;
  minWords: number;
  chapters: number;
}

const KEY_SETTINGS = 'nf.settings';
const KEY_BOOK = 'nf.book';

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

export function loadBook(): BookState | null {
  try {
    const raw = localStorage.getItem(KEY_BOOK);
    return raw ? (JSON.parse(raw) as BookState) : null;
  } catch {
    return null;
  }
}

export function saveBook(b: BookState): void {
  localStorage.setItem(KEY_BOOK, JSON.stringify(b));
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
