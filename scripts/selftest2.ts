import { normalizeOutline, parseOutline, emptyBook } from '../src/engine/pipeline';

const raw30 = Array.from({ length: 34 }, (_, i) => `第${i + 1}章 标题${i + 1}｜冲突${i + 1}｜钩子${i + 1}`).join('\n');
const cut = normalizeOutline(raw30, 12);
const cn = '第一章 起风｜冲突A｜钩子A\n第二章：落雨｜冲突B｜钩子B\n别的杂讯';
const cutCn = normalizeOutline(cn, 12);
const b1 = emptyBook('甲', '灵感A', '玄幻');
const b2 = emptyBook('乙', '灵感B', '科幻');

console.log(JSON.stringify({
  trimmed_lines: cut.split('\n').length,
  first: cut.split('\n')[0],
  last: cut.split('\n').slice(-1)[0],
  chinese_norm: cutCn.split('\n'),
  parsed: parseOutline(cutCn).map((x) => x.title),
  distinct_ids: b1.id !== b2.id,
  empty_fields: [b1.world, b1.chars, b1.outline].every((x) => x === '') && b1.chapters.length === 0,
}, null, 2));
