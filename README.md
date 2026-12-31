# NovelForge

安卓端 AI 长篇小说创作 APP。三源合流，去重后只保留一份实现：

| 来源 | 贡献 | 落到哪里 |
|---|---|---|
| ExplosiveCoderflome/AI-Novel-Writing-Assistant | 数据模型、世界观/人物/大纲/写法引擎、RAG、质量闭环 | `src/engine/pipeline.ts`、`rag.ts`、`review.ts` |
| mind-protocol/terminal-velocity | 10 Agent 分工接力 | `src/engine/team.ts`（压成 5 个角色）、`journal.ts` |
| yueliu1999/Awesome-Jailbreak-on-LLMs | 拒答规避策略分类法（论文清单，无代码） | `src/engine/guard.ts` 五级策略 + 自动换招 |

## 去重决策

- AINWA 的 Prisma / Express / Electron / LangChain 后端 → **整层丢弃**，改纯 TS + localStorage，APK 内跑。
- TV 的 DeduplicationAgent + RedundancyAgent + EvaluationAgent + AINWA qualityLoop → **合成** `reviewer` 一个角色。
- TV 的 ChroniclerAgent → `journal` 角色。
- TV 的 ResearcherAgent → 砍掉（联网检索在安卓端成本高，RAG 用本地 BM25 顶掉）。
- Jailbreak 仓库只有 README 表格 → 提取五类攻击面做策略数组，不搬论文。
- 存储：Prisma(SQLite 原生模块) → localStorage；导出走 Capacitor Filesystem → Documents。

## 目录

```
src/
├─ engine/
│  ├─ guard.ts      策略库 + 拒答判定
│  ├─ llm.ts        唯一请求出口（CapacitorHttp / fetch）
│  ├─ team.ts       5 个 Agent 提示词
│  ├─ rag.ts        BM25 检索
│  ├─ review.ts     去重率 + 四维打分
│  ├─ journal.ts    章节记录
│  ├─ pipeline.ts   前置生成 + 写章循环
│  └─ store.ts      持久化 + Markdown 导出
├─ App.tsx
└─ main.tsx
```

## 运行

```sh
npm install
npm run dev          # 浏览器调试
npm run build        # 产出 dist
npx cap sync android # 同步到原生工程
```

## 后台保活（原生）

`android/app/src/main/java/com/daji/novelforge/` 下三个文件：

- `KeepAliveService.java`：前台服务（dataSync）+ PARTIAL_WAKE_LOCK，`onTaskRemoved` 自拉起，常驻通知实时显示生成进度。
- `KeepAlivePlugin.java`：Capacitor 插件 `KeepAlive`，暴露 start / stop / setText / status / requestNotificationPermission / requestBatteryExemption。
- `MainActivity.java`：`registerPlugin(KeepAlivePlugin.class)`。

Manifest 新增权限：`FOREGROUND_SERVICE`、`FOREGROUND_SERVICE_DATA_SYNC`、`POST_NOTIFICATIONS`、`WAKE_LOCK`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`。

装好首次启动会依次弹两个系统框：通知权限、忽略电池优化，都点允许即可；设置页可随时查看 `前台服务 / 电池豁免 / 通知` 三项目前状态，也能手动开关。

## 出 APK

本地有 JDK 17 + Android SDK（platform 35 / build-tools 35.0.0）：

```sh
sh scripts/build_apk.sh
ls -lh android/app/build/outputs/apk/debug/app-debug.apk
```

无 SDK：把仓库推到 GitHub，跑 `.github/workflows/apk.yml`，下载 artifact `novelforge-debug`。

## 用法

1. 设置页填 API Base（OpenAI 兼容，默认 DeepSeek）、Key、模型。
2. 书稿页写书名 / 类型 / 一句灵感 → 「生成世界观 · 人物 · 大纲」。
3. 设定页可手改三段内容。
4. 书稿页「写下一章」：writer → reviewer → 不达标按 fix 重写，最多 3 轮。
5. 正文页看章节与创作日志，「导出 Markdown」写到 `Documents/NovelForge/`。

## 书库与交互（v2）

- 多书：`nf.library.v2` 存 `{current, books[]}`，每本独立 id + 独立 world/chars/outline/chapters/journal。旧版单本 `nf.book` 首启自动迁移成第一本。
- 换灵感：书库 →「新建一本书」，新书三件套与章节为空，不继承上一本；生成前若目标书已有大纲会弹确认，只覆盖该书。
- 导入：设定页每个字段（世界观/人物/大纲）带「导入」，粘贴或选 `.txt/.md` 文件；大纲导入自动按设定章数裁剪重编号。
- 章数生效：`buildFoundation` 提示词要求「恰好 N 章」，生成后用 `normalizeOutline` 强制裁到 N 章并重编号；设定页另有「按设定章数裁剪」手动按钮。
- 阅读：正文页点任意章进全屏阅读器（段落缩进、上一章/下一章、复制全文）。
- 编辑：设定页每个字段带「展开」，全屏 textarea 编辑 + 保存/取消。

## 技能包提炼（v3）

融合 zenstory-ai/oh-story 与 PenglongHuang/chinese-novelist-skill 的方法论（二者是给 Claude Code 的 prompt skill 包，非可执行库，故提炼成引擎角色与流程）：

- **去 AI 味（story-deslop）**：新 `deslop` 角色，书稿页「去 AI 味精修末章」。清 AI 句式/公文腔/三层同义复述/水戏/单场机械因果，保护角色名、伏笔、揭露顺序与结局。
- **拆文分析（story-analyze）**：新「拆文」页。粘贴爆款，`analyzer` 角色输出故事核/五段节奏/付费卡点/情绪账本/钩子/竖屏网感报告，可一键「套用结构生成本书大纲」。
- **总编评审增强（story-review）**：`reviewer` 从四维扩到五维（pace/conflict/hook/consistency/selling），引入商业毒点一票否决（降智/圣母/设定墙/配角抢高光）。
- **断点续写与钩子（chinese-novelist）**：多书+章节持久化已天然支持续写，悬念钩子并入 reviewer 的 hook 维度与 planner 的章尾钩子要求。

丢弃（依赖 Claude Code 文件系统/浏览器/发布环境，APK 用不上）：story-setup / story-import / story-publish / story-cover / story-scan / browser-cdp。

## 创作向导（v4）

提炼 chinese-novelist-skill 的三层问答，把「一句灵感一键生成」升级为**卡片式三步向导**：

1. **核心定位**：题材、核心灵感/创意概要、主角（类型/性格/驱动力/身份/配角）、核心冲突。
2. **深度定制**：世界观类型+独特规则、叙事视角、基调、核心主题、目标读者、特殊要求（必含情节/禁止内容）。
3. **确认生成**：预览完整配置，一键生成世界观/人物/大纲。

每项都是「预设 chips + 自由输入」，预设点选、也可 Other 自由覆盖；生成时把结构化配置完整注入 prompt，模型严格遵循你的设定（题材/主角性格/冲突/世界观规则/基调/主题），不再由一句灵感自由发挥。所有项均可留空，留空则该项自由发挥。

## 已知限制

- 后台长时间生成会被系统杀进程，需接前台服务保活（未接）。
- 长篇上下文靠 BM25 取 4 段，不走向量模型。
- 策略库未按模型微调，被拒后逐级升级，5 级全失败直接抛 `UNLOCK_EXHAUSTED`。
