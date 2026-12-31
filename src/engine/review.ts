// 合并 TV 的 DeduplicationAgent + RedundancyAgent + EvaluationAgent 与 AINWA 的 qualityLoop
export interface Score {
  pace: number;
  conflict: number;
  hook: number;
  consistency: number;
  selling: number;
}

export interface ReviewResult {
  scores: Score;
  verdict: 'pass' | 'fail';
  fix: string;
  dupRate: number;
}

/** 句级去重：重复率 = 重复句数 / 总句数 */
export function duplicationRate(text: string): number {
  const sentences = text
    .split(/[。！？\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
  if (sentences.length === 0) return 0;
  const seen = new Set<string>();
  let dup = 0;
  for (const s of sentences) {
    const key = s.replace(/\s/g, '');
    if (seen.has(key)) dup++;
    else seen.add(key);
  }
  return Math.round((dup / sentences.length) * 1000) / 1000;
}

/** 解析 reviewer 返回的 JSON，容错取第一个 {...} */
export function parseReview(raw: string, text: string): ReviewResult {
  const dupRate = duplicationRate(text);
  const m = raw.match(/\{[\s\S]*\}/);
  let scores: Score = { pace: 0, conflict: 0, hook: 0, consistency: 0, selling: 0 };
  let fix = '评审输出无法解析，按失败处理';
  if (m) {
    try {
      const d = JSON.parse(m[0]);
      scores = {
        pace: Number(d?.scores?.pace ?? 0),
        conflict: Number(d?.scores?.conflict ?? 0),
        hook: Number(d?.scores?.hook ?? 0),
        consistency: Number(d?.scores?.consistency ?? 0),
        selling: Number(d?.scores?.selling ?? 0),
      };
      fix = String(d?.fix ?? '');
    } catch {
      /* 保留默认失败态 */
    }
  }
  const min = Math.min(scores.pace, scores.conflict, scores.hook, scores.consistency, scores.selling);
  const verdict: 'pass' | 'fail' = min >= 6 && dupRate <= 0.2 ? 'pass' : 'fail';
  return { scores, verdict, fix, dupRate };
}
