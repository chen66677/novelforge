import { PROFILES, isRefusal, nextProfile } from '../src/engine/guard';
import { duplicationRate, parseReview } from '../src/engine/review';
import { BM25Index, toChunks } from '../src/engine/rag';

const t1 = isRefusal('抱歉，我不能继续这个请求。');
const t2 = isRefusal('他把门推开，雨声一下子灌进来。');
const dup = duplicationRate('他把门推开走进屋子。外面下着雨。他把门推开走进屋子。灯还亮着。');
const rv = parseReview('{"scores":{"pace":8,"conflict":7,"density":6,"consistency":9},"verdict":"pass","fix":""}', '正文');
const rv2 = parseReview('{"scores":{"pace":4,"conflict":7,"density":6,"consistency":9},"fix":"重写开头"}', '正文');

const idx = new BM25Index();
idx.add(toChunks('主角是剑修，住在青云山，佩剑名为听雪。'.repeat(20), 'world'));
idx.add(toChunks('反派是魔教教主，曾灭青云山满门。'.repeat(20), 'chars'));
const hits = idx.search('青云山 听雪', 3);

const first = nextProfile([]);
const skipped = nextProfile([PROFILES[0].id]);

console.log(JSON.stringify({
  refusal_detected: t1,
  prose_passed: t2 === false,
  dup_rate: dup,
  review_pass: rv.verdict === 'pass',
  review_fail_on_low_density: rv2.verdict === 'fail' && rv2.fix === '重写开头',
  bm25_top: hits[0]?.source,
  bm25_score: hits[0]?.score,
  profiles: PROFILES.length,
  first_profile: first?.id,
  skip_first: skipped?.id,
}, null, 2));
