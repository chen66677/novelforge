import { emptyConfig, configToPrompt, configFilled, OPTIONS } from '../src/engine/config';

const c = emptyConfig('一个废柴赘婿觉醒神医传承');
c.genre = '都市现实';
c.protagType = '男性主角';
c.protagPersonality = '成长逆袭';
c.protagDrive = '野心生存';
c.conflict = '权力争夺';
c.worldType = '现实世界';
c.pov = '第三人称限制';
c.tone = '紧张刺激';
c.theme = '成长蜕变';
c.audience = '大众读者';
c.special = '不要圣母，女主是医生';

const prompt = configToPrompt(c);
const empty = emptyConfig('');

console.log(JSON.stringify({
  filled: configFilled(c),
  options_genre: OPTIONS.genre.length,
  options_empty_for_text: OPTIONS.premise.length === 0 && OPTIONS.special.length === 0,
  prompt_has_genre: prompt.includes('题材：都市现实'),
  prompt_has_protag: prompt.includes('成长逆袭') && prompt.includes('野心生存'),
  prompt_has_special: prompt.includes('不要圣母'),
  empty_prompt_trimmed_empty: configToPrompt(empty).trim() === '',
  no_orphan_sep: !prompt.includes('；关键配角：'),
}, null, 2));
