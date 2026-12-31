import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookState,
  buildFoundation,
  emptyBook,
  normalizeOutline,
  parseOutline,
  runStage,
  writeChapter,
} from './engine/pipeline';
import { LLMOpts } from './engine/llm';
import {
  Library,
  Settings,
  defaultSettings,
  exportBook,
  loadLibrary,
  loadSettings,
  saveLibrary,
  saveSettings,
} from './engine/store';
import { parseJournal } from './engine/journal';
import { analyzeStory, deslopChapter, reportToOutline } from './engine/craft';
import {
  KeepAliveStatus,
  armKeepAlive,
  disarmKeepAlive,
  keepAliveStatus,
  pushKeepAliveText,
} from './engine/keepalive';

type Tab = 'book' | 'plan' | 'run' | 'anly' | 'cfg';
type Field = 'world' | 'chars' | 'outline';
type Modal =
  | { kind: 'shelf' }
  | { kind: 'edit'; field: Field }
  | { kind: 'import'; field: Field }
  | { kind: 'read'; index: number }
  | null;

const FIELD_LABEL: Record<Field, string> = {
  world: '世界观',
  chars: '人物',
  outline: '大纲（每行「第N章 标题｜冲突点｜钩子」）',
};

export default function App() {
  const [tab, setTab] = useState<Tab>('book');
  const [cfg, setCfg] = useState<Settings>(() => loadSettings());
  const [lib, setLib] = useState<Library>(() => loadLibrary());
  const [modal, setModal] = useState<Modal>(null);
  const [draft, setDraft] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ka, setKa] = useState<KeepAliveStatus | null>(null);
  const [keepOn, setKeepOn] = useState(true);
  const [anlySrc, setAnlySrc] = useState('');
  const [anlyPlatform, setAnlyPlatform] = useState('番茄');
  const [anlyReport, setAnlyReport] = useState('');
  const [anlyBusy, setAnlyBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const book = lib.books.find((b) => b.id === lib.current) ?? lib.books[lib.books.length - 1];

  useEffect(() => saveSettings(cfg), [cfg]);
  useEffect(() => saveLibrary(lib), [lib]);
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

  /** 只改当前这一本，其它书不动 */
  function update(patch: Partial<BookState>) {
    setLib((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === book.id ? { ...b, ...patch, updatedAt: Date.now() } : b)),
    }));
  }

  function addBook() {
    const nb = emptyBook(`新书 ${lib.books.length + 1}`, '', '玄幻');
    setLib((prev) => ({ current: nb.id, books: [...prev.books, nb] }));
    setModal(null);
    setTab('book');
  }

  function removeBook(id: string) {
    if (!window.confirm('删除这本书？大纲与正文一起删掉，不可恢复。')) return;
    setLib((prev) => {
      const books = prev.books.filter((b) => b.id !== id);
      if (books.length === 0) {
        const nb = emptyBook('未命名', '', '玄幻');
        return { current: nb.id, books: [nb] };
      }
      return { current: prev.current === id ? books[books.length - 1].id : prev.current, books };
    });
  }

  function openBook(id: string) {
    setLib((prev) => ({ ...prev, current: id }));
    setModal(null);
    setTab('book');
  }

  function renameBook(id: string, title: string) {
    setLib((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === id ? { ...b, title, updatedAt: Date.now() } : b)),
    }));
  }

  async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (!cfg.key) {
      setErr('缺少 API Key：去「设置」填一下再跑。');
      return undefined;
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
    if ((book.world || book.chars || book.outline || book.chapters.length > 0) &&
        !window.confirm('重新生成会覆盖本书的世界观/人物/大纲（正文不动），继续？')) {
      return;
    }
    await guard(async () => {
      const next: BookState = { ...book, chapters: book.chapters, journal: book.journal };
      await buildFoundation(next, opts, cfg.autoUnlock, push, cfg.chapters);
      update({
        world: next.world,
        chars: next.chars,
        outline: normalizeOutline(next.outline, cfg.chapters),
      });
      push(`前置生成完成：${parseOutline(next.outline).length} 章大纲`);
    });
  }

  function refitOutline() {
    const out = normalizeOutline(book.outline, cfg.chapters);
    update({ outline: out });
    push(`大纲已按设定章数裁到 ${parseOutline(out).length} 章`);
  }

  async function doChapter() {
    await guard(async () => {
      const plan = parseOutline(book.outline);
      const index = book.chapters.length + 1;
      const title = plan[index - 1]?.title ?? `第${index}章`;
      const r = await writeChapter(book, index, title, opts, cfg.autoUnlock, cfg.minWords, push);
      const j = await runStage('journal', `本章正文：\n${r.text.slice(-3000)}`, opts, cfg.autoUnlock);
      const entry = parseJournal(j.text, index, title);
      update({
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

  async function doDeslop() {
    const last = book.chapters[book.chapters.length - 1];
    if (!last) {
      setErr('还没有正文可精修。');
      return;
    }
    await guard(async () => {
      const r = await deslopChapter(last.text, book.title, opts, cfg.autoUnlock);
      update({
        chapters: book.chapters.map((c) =>
          c.index === last.index ? { ...c, text: r.text } : c,
        ),
      });
      push(`去 AI 味完成：${r.before} → ${r.after} 字`);
    });
  }

  async function doAnalyze() {
    if (!anlySrc.trim()) {
      setErr('请先粘贴要拆解的范文正文。');
      return;
    }
    setAnlyBusy(true);
    setErr('');
    try {
      const r = await analyzeStory(anlySrc, anlyPlatform, opts, cfg.autoUnlock);
      setAnlyReport(r);
      push('拆文完成');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setAnlyBusy(false);
    }
  }

  async function doReportToOutline() {
    if (!anlyReport.trim()) {
      setErr('先拆文，再套用结构。');
      return;
    }
    await guard(async () => {
      const out = await reportToOutline(anlyReport, book.premise, cfg.chapters, opts, cfg.autoUnlock);
      update({ outline: normalizeOutline(out, cfg.chapters) });
      setTab('plan');
      push(`已按拆文结构生成 ${cfg.chapters} 章大纲`);
    });
  }

  function openEdit(field: Field) {
    setDraft(book[field]);
    setModal({ kind: 'edit', field });
  }

  function saveEdit(field: Field) {
    update({ [field]: draft } as Partial<BookState>);
    setModal(null);
  }

  function openImport(field: Field) {
    setDraft('');
    setModal({ kind: 'import', field });
  }

  function confirmImport(field: Field) {
    const text = draft.trim();
    if (!text) return;
    const value = field === 'outline' ? normalizeOutline(text, cfg.chapters) : text;
    update({ [field]: value } as Partial<BookState>);
    push(`已导入${FIELD_LABEL[field].slice(0, 2)}：${value.length} 字`);
    setModal(null);
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => setDraft(String(rd.result ?? ''));
    rd.readAsText(f, 'utf-8');
    e.target.value = '';
  }

  const totalChars = book.chapters.reduce((a, c) => a + c.text.length, 0);
  const plan = parseOutline(book.outline);

  return (
    <div className="app">
      <header>
        <span className="ttl" onClick={() => setModal({ kind: 'shelf' })}>
          {book.title || '未命名'} <span className="caret">▾</span>
        </span>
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
              <input value={book.title} onChange={(e) => update({ title: e.target.value })} />
              <label>类型</label>
              <input value={book.genre} onChange={(e) => update({ genre: e.target.value })} />
              <label>核心设定（一句灵感，只属于这一本书）</label>
              <textarea value={book.premise} onChange={(e) => update({ premise: e.target.value })} />
              <button className="primary" disabled={busy} onClick={doFoundation}>
                {busy ? '生成中…' : book.outline ? '重新生成世界观 · 人物 · 大纲' : '生成世界观 · 人物 · 大纲'}
              </button>
              <button className="ghost" style={{ marginTop: 8, width: '100%' }} onClick={() => setModal({ kind: 'shelf' })}>
                新建 / 切换书（换灵感请点这里新建一本）
              </button>
            </div>
            <div className="card">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="ghost" disabled={busy || !book.outline} onClick={doChapter}>
                  写下一章
                </button>
                <button className="ghost" disabled={busy || book.chapters.length === 0} onClick={doDeslop}>
                  去 AI 味精修末章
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
              <div className="field-head">
                <label>世界观</label>
                <span className="sp" />
                <button className="mini" onClick={() => openImport('world')}>
                  导入
                </button>
                <button className="mini" onClick={() => openEdit('world')}>
                  展开
                </button>
              </div>
              <textarea value={book.world} onChange={(e) => update({ world: e.target.value })} />
              <div className="field-head">
                <label>人物</label>
                <span className="sp" />
                <button className="mini" onClick={() => openImport('chars')}>
                  导入
                </button>
                <button className="mini" onClick={() => openEdit('chars')}>
                  展开
                </button>
              </div>
              <textarea value={book.chars} onChange={(e) => update({ chars: e.target.value })} />
              <div className="field-head">
                <label>大纲（每行「第N章 标题｜冲突点｜钩子」）</label>
                <span className="sp" />
                <button className="mini" onClick={() => openImport('outline')}>
                  导入
                </button>
                <button className="mini" onClick={() => openEdit('outline')}>
                  展开
                </button>
              </div>
              <textarea
                style={{ minHeight: 180 }}
                value={book.outline}
                onChange={(e) => update({ outline: e.target.value })}
              />
              <div className="tag">
                已解析 {plan.length} 章 · 设定章数 {cfg.chapters}
              </div>
              <button className="ghost" style={{ marginTop: 8 }} onClick={refitOutline}>
                按设定章数裁到 {cfg.chapters} 章
              </button>
            </div>
          </>
        )}

        {tab === 'run' && (
          <>
            <div className="card">
              {book.chapters.length === 0 && <span className="tag">还没有正文。</span>}
              {book.chapters.map((c) => (
                <div
                  className="ch"
                  key={c.index}
                  onClick={() => setModal({ kind: 'read', index: c.index })}
                >
                  <b>
                    第{c.index}章 {c.title}
                  </b>
                  <span className="tag">
                    {c.text.length} 字 · 点开阅读
                  </span>
                  <div style={{ color: 'var(--dim)', fontSize: 13, marginTop: 6 }}>
                    {c.text.slice(0, 80)}…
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

        {tab === 'anly' && (
          <>
            <div className="card">
              <label>拆文（借鉴爆款结构，非照抄）</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="tag" style={{ margin: 0 }}>平台</span>
                <select value={anlyPlatform} onChange={(e) => setAnlyPlatform(e.target.value)}>
                  {['番茄', '七猫', '起点', '晋江', '知乎盐言', '黑岩', '点众', '未指定'].map((x) => (
                    <option key={x} value={x}>{x}</option>
                  ))}
                </select>
              </div>
              <textarea
                style={{ minHeight: 200, marginTop: 10 }}
                value={anlySrc}
                onChange={(e) => setAnlySrc(e.target.value)}
                placeholder="粘贴要拆解的范文正文（故事核、节奏、卡点、钩子、网感）"
              />
              <button className="primary" disabled={anlyBusy} onClick={doAnalyze}>
                {anlyBusy ? '拆解中…' : '开始拆文'}
              </button>
            </div>

            {anlyReport && (
              <div className="card">
                <label>拆文报告</label>
                <div className="prose" style={{ whiteSpace: 'pre-wrap' }}>
                  {anlyReport}
                </div>
                <button className="primary" disabled={busy} onClick={doReportToOutline}>
                  套用结构生成本书大纲（{cfg.chapters} 章）
                </button>
              </div>
            )}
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
              <label>计划章数（只影响大纲生成与裁剪）</label>
              <input
                type="number"
                value={cfg.chapters}
                onChange={(e) => setCfg({ ...cfg, chapters: Math.max(1, Number(e.target.value) || 12) })}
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
            ['anly', '拆文'],
            ['cfg', '设置'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      {modal?.kind === 'shelf' && (
        <div className="sheet">
          <div className="sheet-head">
            <b>书库</b>
            <span className="sp" />
            <button className="mini" onClick={() => setModal(null)}>
              关闭
            </button>
          </div>
          <div className="sheet-body">
            <button className="primary" onClick={addBook}>
              ＋ 新建一本书（新灵感 → 空书架，不继承上一本）
            </button>
            {lib.books.map((b) => (
              <div className={`book-row ${b.id === book.id ? 'cur' : ''}`} key={b.id}>
                <input value={b.title} onChange={(e) => renameBook(b.id, e.target.value)} />
                <div className="tag">
                  {b.chapters.length} 章 · {b.chapters.reduce((a, c) => a + c.text.length, 0)} 字 ·{' '}
                  {parseOutline(b.outline).length} 章大纲
                  {b.id === lib.current ? ' · 当前' : ''}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button className="ghost" onClick={() => openBook(b.id)}>
                    打开
                  </button>
                  <button className="ghost" onClick={() => removeBook(b.id)}>
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {modal?.kind === 'edit' && (
        <div className="sheet">
          <div className="sheet-head">
            <b>{FIELD_LABEL[modal.field]}</b>
            <span className="sp" />
            <span className="tag">{draft.length} 字</span>
          </div>
          <div className="sheet-body" style={{ padding: 0 }}>
            <textarea
              className="full-edit"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
            />
          </div>
          <div className="sheet-foot">
            <button className="ghost" onClick={() => setModal(null)}>
              取消
            </button>
            <button className="primary" style={{ marginTop: 0 }} onClick={() => saveEdit(modal.field)}>
              保存
            </button>
          </div>
        </div>
      )}

      {modal?.kind === 'import' && (
        <div className="sheet">
          <div className="sheet-head">
            <b>导入{FIELD_LABEL[modal.field].replace(/（.*/, '')}</b>
            <span className="sp" />
            <button className="mini" onClick={() => setModal(null)}>
              关闭
            </button>
          </div>
          <div className="sheet-body">
            <div className="tag">粘贴文本，或从文件读取（.txt/.md），确认后覆盖本书该字段。</div>
            <input ref={fileRef} type="file" accept=".txt,.md,.text,text/plain" hidden onChange={onPickFile} />
            <button className="ghost" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()}>
              选择文件
            </button>
            <textarea
              style={{ minHeight: 240, marginTop: 10 }}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="在这里粘贴世界观 / 人物 / 大纲内容"
            />
          </div>
          <div className="sheet-foot">
            <button className="ghost" onClick={() => setModal(null)}>
              取消
            </button>
            <button className="primary" style={{ marginTop: 0 }} disabled={!draft.trim()} onClick={() => confirmImport(modal.field)}>
              确认导入
            </button>
          </div>
        </div>
      )}

      {modal?.kind === 'read' && (() => {
        const ch = book.chapters.find((c) => c.index === modal.index);
        if (!ch) return null;
        const i = book.chapters.findIndex((c) => c.index === modal.index);
        const prev = book.chapters[i - 1];
        const next = book.chapters[i + 1];
        return (
          <div className="sheet reader">
            <div className="sheet-head">
              <b>
                第{ch.index}章 {ch.title}
              </b>
              <span className="sp" />
              <span className="tag">{ch.text.length} 字</span>
              <button className="mini" onClick={() => setModal(null)}>
                关闭
              </button>
            </div>
            <div className="sheet-body reader-body">
              {ch.text.split(/\n+/).map((p, k) => (
                <p key={k}>{p}</p>
              ))}
            </div>
            <div className="sheet-foot">
              <button className="ghost" disabled={!prev} onClick={() => prev && setModal({ kind: 'read', index: prev.index })}>
                上一章
              </button>
              <button
                className="ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(ch.text);
                  push(`已复制第${ch.index}章`);
                }}
              >
                复制全文
              </button>
              <button className="primary" style={{ marginTop: 0 }} disabled={!next} onClick={() => next && setModal({ kind: 'read', index: next.index })}>
                下一章
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
