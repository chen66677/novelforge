// 三层递进式创作配置（提炼自 chinese-novelist-skill phase1）
export interface NovelConfig {
  genre: string;             // 题材
  premise: string;           // 创意概要 / 一句灵感
  protagType: string;        // 主角类型
  protagPersonality: string; // 核心性格
  protagDrive: string;       // 驱动力
  protagIdentity: string;    // 身份/职业
  sideChars: string;         // 关键配角
  conflict: string;          // 核心冲突
  worldType: string;         // 世界观类型
  worldDetail: string;       // 世界观细节/独特规则
  pov: string;               // 叙事视角
  tone: string;              // 基调
  theme: string;             // 核心主题
  audience: string;          // 目标读者
  special: string;           // 特殊要求
}

export const emptyConfig = (premise = ''): NovelConfig => ({
  genre: '',
  premise,
  protagType: '',
  protagPersonality: '',
  protagDrive: '',
  protagIdentity: '',
  sideChars: '',
  conflict: '',
  worldType: '',
  worldDetail: '',
  pov: '',
  tone: '',
  theme: '',
  audience: '',
  special: '',
});

export const OPTIONS: Record<keyof NovelConfig, string[]> = {
  genre: ['悬疑推理', '言情', '奇幻玄幻', '科幻未来', '武侠仙侠', '历史架空', '都市现实', '成长校园'],
  premise: [],
  protagType: ['男性主角', '女性主角', '双主角', '群像戏'],
  protagPersonality: ['热血正义', '冷静智慧', '成长逆袭', '阴暗腹黑'],
  protagDrive: ['复仇雪恨', '爱情守护', '责任使命', '野心生存'],
  protagIdentity: [],
  sideChars: [],
  conflict: ['查明真相', '生死存亡', '爱情阻碍', '权力争夺'],
  worldType: ['现实世界', '架空历史', '完全虚构世界', '未来科幻世界'],
  worldDetail: [],
  pov: ['第三人称限制', '第三人称全知', '第一人称', '多视角切换'],
  tone: ['紧张刺激', '温情治愈', '轻松幽默', '沉重深刻'],
  theme: ['成长蜕变', '正义复仇', '爱与牺牲', '权力欲望'],
  audience: ['大众读者', '青少年读者', '成熟读者'],
  special: [],
};

/** 只保留非空字段，拼成结构化设定注入 prompt */
export function configToPrompt(c: NovelConfig): string {
  const seg: string[] = [];
  if (c.genre) seg.push(`题材：${c.genre}`);
  if (c.premise) seg.push(`核心灵感/创意概要：${c.premise}`);
  if (c.protagType || c.protagPersonality || c.protagDrive || c.protagIdentity || c.sideChars) {
    const parts = [c.protagType, c.protagPersonality && `性格${c.protagPersonality}`, c.protagDrive && `驱动力${c.protagDrive}`, c.protagIdentity && `身份${c.protagIdentity}`].filter(Boolean);
    seg.push(`主角：${parts.join('，')}${c.sideChars ? `；关键配角：${c.sideChars}` : ''}`);
  }
  if (c.conflict) seg.push(`核心冲突：${c.conflict}`);
  if (c.worldType || c.worldDetail) seg.push(`世界观：${c.worldType}${c.worldDetail ? `（独特规则：${c.worldDetail}）` : ''}`);
  if (c.pov) seg.push(`叙事视角：${c.pov}`);
  if (c.tone) seg.push(`基调：${c.tone}`);
  if (c.theme) seg.push(`核心主题：${c.theme}`);
  if (c.audience) seg.push(`目标读者：${c.audience}`);
  if (c.special) seg.push(`特殊要求：${c.special}`);
  return seg.join('\n');
}

/** 已填字段数，用于向导步骤指示 */
export function configFilled(c: NovelConfig): number {
  return Object.values(c).filter((v) => v && v.trim()).length;
}
