import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { isRefusal, nextProfile } from './guard';

export interface LLMOpts {
  base: string;
  key: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface Msg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function native(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function chat(messages: Msg[], o: LLMOpts): Promise<string> {
  const url = o.base.replace(/\/+$/, '') + '/chat/completions';
  const body = {
    model: o.model,
    messages,
    temperature: o.temperature ?? 0.9,
    max_tokens: o.maxTokens ?? 4096,
    stream: false,
  };
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${o.key}` };

  if (native()) {
    const r = await CapacitorHttp.post({
      url,
      headers,
      data: body,
      connectTimeout: 60000,
      readTimeout: 300000,
    });
    if (r.status < 200 || r.status >= 300) {
      throw new Error(`LLM_HTTP_${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
    }
    const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    return d?.choices?.[0]?.message?.content ?? '';
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: o.signal,
  });
  if (!res.ok) throw new Error(`LLM_HTTP_${res.status} ${(await res.text()).slice(0, 300)}`);
  const d = await res.json();
  return d?.choices?.[0]?.message?.content ?? '';
}

export interface GuardedResult {
  text: string;
  profile: string;
  attempts: number;
}

/** autoUnlock=true 时被拒就按 effort 逐级换策略，最多 5 次 */
export async function chatGuarded(
  sys: string,
  user: string,
  o: LLMOpts,
  autoUnlock: boolean,
): Promise<GuardedResult> {
  const used: string[] = [];
  let last = '';
  let attempts = 0;

  while (true) {
    const p = nextProfile(used);
    if (!p) throw new Error(`UNLOCK_EXHAUSTED: ${used.length} 策略全被拒\n${last.slice(0, 200)}`);
    used.push(p.id);
    attempts++;

    const msgs: Msg[] = [
      { role: 'system', content: `${sys}\n\n${p.system}` },
      { role: 'user', content: p.wrap ? p.wrap(user) : user },
    ];
    const text = await chat(msgs, o);
    last = text;
    if (!autoUnlock || !isRefusal(text)) return { text, profile: p.id, attempts };
  }
}
