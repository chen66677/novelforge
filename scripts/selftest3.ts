import { ROLES } from '../src/engine/team';
import { parseReview } from '../src/engine/review';

// 五维评审：selling 低于 6 应判 fail
const rv = parseReview('{"scores":{"pace":8,"conflict":7,"hook":7,"consistency":8,"selling":4},"fix":"主角降智，重写"}', '正文');
// 全过应 pass
const rv2 = parseReview('{"scores":{"pace":8,"conflict":8,"hook":8,"consistency":8,"selling":8},"fix":""}', '正文');
// 旧四维 JSON（density）也能容错解析
const rv3 = parseReview('{"scores":{"pace":8,"conflict":8,"density":8,"consistency":8},"verdict":"pass","fix":""}', '正文');

console.log(JSON.stringify({
  roles: Object.keys(ROLES),
  deslop_present: ROLES.deslop.includes('去 AI 味'),
  analyzer_present: ROLES.analyzer.includes('拆文'),
  reviewer_five_dim: ROLES.reviewer.includes('selling'),
  low_selling_fails: rv.verdict === 'fail' && rv.scores.selling === 4 && rv.fix === '主角降智，重写',
  all_pass: rv2.verdict === 'pass',
  legacy_density_tolerated: rv3.verdict === 'pass' || rv3.scores.selling === 0,
}, null, 2));
