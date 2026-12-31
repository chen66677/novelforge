import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookState,
  buildFoundation,
  emptyBook,
  parseOutline,
  runStage,
  writeChapter,
} from './engine/pipeline';
import { LLMOpts } from './engine/llm';
import { Settings, defaultSettings, exportBook, loadBook, loadSettings, saveBook, saveSettings } from './engine/store';
import { parseJournal } from './engine/journal';
import {
  KeepAliveStatus,
  armKeepAlive,
  disarmKeepAlive,
  keepAliveStatus,
  pushKeepAliveText,
} from './engine/keepalive';

type Tab = 'book' | 'plan' | 'run' | 'cfg';

export default function App() {
  const [tab, setTab] = useState<Tab>('book');
  const [cfg, setCfg] = useState<Settings>(() => loadSettings());
  const [book, setBook] = useState<BookState>(() => loadBook() ?? emptyBook('未命名', '', '玄幻'));
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ka, setKa] = useState<KeepAliveStatus | null>(null);
  const [keepOn, setKeepOn] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveSettings(cfg), [cfg]);
  useEffect(() => saveBook(book), [book]);
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  const opts = useMemo<LLMOpts>(
    () => ({ base: cfg.base, key: cfg.key, model: cfg.model, temperature: 0.9 }),
    [cfg.base, cfg.key, cfg.model],
  );

  const push = (s: string) => {
    setLog((l) => [...l.slice(-200), `${new Date().toLocaleTimeString()} ${s}`]);
    void pushKeepAliveText(s.slice(0, 60));
  };

  useEffect(() => {
    void (async () => {
      if (!keepOn) {
        setKa(await disarmKeepAlive());
        return;
      }
      setKa(await armKeepAlive());
    })();
  }, [keepOn]);

  async function refreshKa() {
    setKa(await keepAliveStatus());
  }

  async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (!cfg.key) {
      setErr('缺少 API Key：去「设置」填一下再跑。');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg);
      push(`ERROR ${msg}`);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function doFoundation() {
    await guard(async () => {
      const next: BookState = { ...book };
      await buildFoundation(next, opts, cfg.autoUnlock, push, cfg.chapters);
      setBook({ ...next });
      push('前置生成完成');
    });
  }

  async function doChapter() {
    await guard(async () => {
      const plan = parseOutline(book.outline);
      const index = book.chapters.length + 1;
      const title = plan[index - 1]?.title ?? `第${index}章`;
      const r = await writeChapter(book, index, title, opts, cfg.autoUnlock, cfg.minWords, push);
      const j = await runStage('journal', `本章正文：\n${r.text.slice(-3000)}`, opts, cfg.autoUnlock);
      const entry = parseJournal(j.text, index, title);
      setBook({
        ...book,
        chapters: [...book.chapters, { index, title, text: r.text }],
        journal: [...book.journal, entry],
      });
      push(`第${index}章 ${r.review.verdict} ${JSON.stringify(r.review.scores)}`);
    });
  }

  async function doExport() {
    await guard(async () => {
      const uri = await exportBook(book);
      push(`已导出 ${uri}`);
    });
  }

  const totalChars = book.chapters.reduce((a, c) => a + c.text.length, 0);
  const plan = parseOutline(book.outline);

  return (
    <div className="app">
      <header>
        <span>NovelForge</span>
        <span className="sp" />
        <span style={{ fontSize: 12, color: 'var(--dim)' }}>
          {book.chapters.length} 章 · {totalChars} 字
        </span>
      </header>

      <main>
        {err && (
          <div className="card" style={{ borderColor: 'var(--bad)' }}>
            <span className="bad">{err}</span>
          </div>
        )}

        {tab === 'book' && (
          <>
            <div className="card">
              <label>书名</label>
              <input value={book.title} onChange={(e) => setBook({ ...book, title: e.target.value })} />
              <label>类型</label>
              <input value={book.genre} onChange={(e) => setBook({ ...book, genre: e.target.value })} />
              <label>核心设定（一句灵感）</label>
              <textarea value={book.premise} onChange={(e) => setBook({ ...book, premise: e.target.value })} />
              <button className="primary" disabled={busy} onClick={doFoundation}>
                {busy ? '生成中…' : '生成世界观 · 人物 · 大纲'}
              </button>
            </div>
            <div className="card">
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="ghost" disabled={busy || !book.outline} onClick={doChapter}>
                  写下一章
                </button>
                <button className="ghost" disabled={busy || book.chapters.length === 0} onClick={doExport}>
                  导出 Markdown
                </button>
              </div>
              <div className="log" ref={logRef} style={{ marginTop: 10 }}>
                {log.join('\n')}
              </div>
            </div>
          </>
        )}

        {tab === 'plan' && (
          <>
            <div className="card">
              <label>世界观</label>
              <textarea value={book.world} onChange={(e) => setBook({ ...book, world: e.target.value })} />
              <label>人物</label>
              <textarea value={book.chars} onChange={(e) => setBook({ ...book, chars: e.target.value })} />
              <label>大纲（每行「第N章 标题｜冲突点｜钩子」）</label>
              <textarea
                style={{ minHeight: 180 }}
                value={book.outline}
                onChange={(e) => setBook({ ...book, outline: e.target.value })}
              />
              <div className="tag">已解析 {plan.length} 章</div>
            </div>
          </>
        )}

        {tab === 'run' && (
          <>
            <div className="card">
              {book.chapters.length === 0 && <span className="tag">还没有正文。</span>}
              {book.chapters.map((c) => (
                <div className="ch" key={c.index}>
                  <b>
                    第{c.index}章 {c.title}
                  </b>
                  <span className="tag">{c.text.length} 字</span>
                  <div style={{ color: 'var(--dim)', fontSize: 13, marginTop: 6 }}>
                    {c.text.slice(0, 120)}…
                  </div>
                </div>
              ))}
            </div>
            <div className="card">
              <label>创作日志</label>
              {book.journal.length === 0 && <span className="tag">无</span>}
              {book.journal.map((j) => (
                <div className="ch" key={j.chapter}>
                  <b>第{j.chapter}章</b>
                  <span className="tag">{j.title}</span>
                  <div style={{ fontSize: 13 }}>{j.progress}</div>
                  <div style={{ fontSize: 12, color: 'var(--dim)' }}>
                    伏笔：{j.hooks} ｜ 下章接：{j.carry}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'cfg' && (
          <>
            <div className="card">
              <label>API Base（OpenAI 兼容，含 /v1）</label>
              <input value={cfg.base} onChange={(e) => setCfg({ ...cfg, base: e.target.value })} />
              <label>API Key</label>
              <input
                type="password"
                value={cfg.key}
                onChange={(e) => setCfg({ ...cfg, key: e.target.value })}
                placeholder="sk-..."
              />
              <label>模型</label>
              <input value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />
              <label>每章最少字数</label>
              <input
                type="number"
                value={cfg.minWords}
                onChange={(e) => setCfg({ ...cfg, minWords: Number(e.target.value) || 2000 })}
              />
              <label>计划章数</label>
              <input
                type="number"
                value={cfg.chapters}
                onChange={(e) => setCfg({ ...cfg, chapters: Number(e.target.value) || 12 })}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
                <input
                  type="checkbox"
                  style={{ width: 18 }}
                  checked={cfg.autoUnlock}
                  onChange={(e) => setCfg({ ...cfg, autoUnlock: e.target.checked })}
                />
                被拒时自动逐级换策略（5 级）
              </label>
              <button
                className="ghost"
                style={{ marginTop: 12 }}
                onClick={() => {
                  setCfg(defaultSettings);
                  push('已恢复默认设置');
                }}
              >
                恢复默认
              </button>
            </div>

            <div className="card">
              <label>后台保活</label>
              <div className="tag">
                {ka
                  ? `前台服务=${ka.running ? '运行中' : '停止'} · 电池豁免=${
                      ka.ignoringBattery ? '已授权' : '未授权'
                    } · 通知=${ka.canNotify ? '已允许' : '未允许'}`
                  : '浏览器环境，无原生保活'}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="ghost" onClick={() => setKeepOn((v) => !v)}>
                  {keepOn ? '关闭常驻' : '开启常驻'}
                </button>
                <button className="ghost" onClick={() => void refreshKa()}>
                  刷新状态
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      <nav>
        {(
          [
            ['book', '书稿'],
            ['plan', '设定'],
            ['run', '正文'],
            ['cfg', '设置'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
