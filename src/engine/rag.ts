// 轻量 BM25，替代 AINWA 的向量库：安卓端不上嵌入模型
export interface Chunk {
  id: string;
  source: string;
  text: string;
}

function tokenize(s: string): string[] {
  const out: string[] = [];
  const cjk = s.match(/[\u4e00-\u9fff]{1,2}/g) ?? [];
  out.push(...cjk);
  const latin = s.toLowerCase().match(/[a-z0-9_]{2,}/g) ?? [];
  out.push(...latin);
  return out;
}

export class BM25Index {
  private docs: { id: string; source: string; text: string; tf: Map<string, number>; len: number }[] = [];
  private df = new Map<string, number>();
  private avgLen = 0;

  add(chunks: Chunk[]): void {
    for (const c of chunks) this.push(c);
    const total = this.docs.reduce((a, d) => a + d.len, 0);
    this.avgLen = this.docs.length ? total / this.docs.length : 1;
  }

  private push(c: Chunk): void {
    const tokens = tokenize(c.text);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    this.docs.push({ id: c.id, source: c.source, text: c.text, tf, len: tokens.length });
  }

  search(query: string, k = 5): { text: string; source: string; score: number }[] {
    const q = tokenize(query);
    const N = this.docs.length || 1;
    const k1 = 1.5;
    const b = 0.75;
    const scored = this.docs.map((d) => {
      let score = 0;
      for (const t of new Set(q)) {
        const f = d.tf.get(t) ?? 0;
        if (!f) continue;
        const n = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / (this.avgLen || 1))));
      }
      return { text: d.text, source: d.source, score };
    });
    return scored
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map((x) => ({ ...x, score: Math.round(x.score * 1000) / 1000 }));
  }
}

export function toChunks(text: string, source: string, size = 400): Chunk[] {
  const chunks: Chunk[] = [];
  for (let i = 0; i < text.length; i += size) {
    const piece = text.slice(i, i + size).trim();
    if (piece.length > 30) chunks.push({ id: `${source}#${i}`, source, text: piece });
  }
  return chunks;
}
