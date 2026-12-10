/**
 * z1-n3 · 不用 SDK，直接 fetch 调 LLM 接口
 *
 * 用 SDK 会让你"感觉会了"，但协议细节全被藏起来。这里要求你手写请求：
 * 端点、鉴权头、body 形状、错误码、超时、重试。
 *
 * 验收会用本地 mock 服务当端点（不需要 token），所以你可以反复练。
 *
 * 交付物：导出 chatOnce(opts) → Promise<{ text: string; usage?: unknown }>
 *   opts: { baseUrl, apiKey?, model, messages, timeoutMs?, maxRetries? }
 *
 * 要求：
 *   - 自己拼 /chat/completions，别 import openai
 *   - 401/429/5xx 要重试（429 遵守 retry-after 头），最多 maxRetries 次
 *   - 超时要抛出一个 message 里带 "timeout" 的错误
 *   - 非 2xx 抛出带有状态码的错误
 */
export interface ChatOpts {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  timeoutMs?: number;
  maxRetries?: number;
}

export interface ChatResult {
  text: string;
  usage?: unknown;
}

interface CompletionBody {
  choices?: { message?: { content?: string | null } }[];
  usage?: unknown;
  error?: { message?: string };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function chatOnce(opts: ChatOpts): Promise<ChatResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    messages,
    timeoutMs = 10_000,
    maxRetries = 2,
  } = opts;

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  let lastErr: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ model, messages, stream: false }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const retriable = res.status === 401 || res.status === 429 || res.status >= 500;
        const text = await res.text();
        if (retriable && attempt < maxRetries) {
          // 429 优先遵守服务端给的 retry-after，否则指数退避
          const retryAfter = Number(res.headers.get("retry-after"));
          const wait = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : Math.min(2000, 200 * 2 ** attempt);
          await sleep(wait);
          continue;
        }
        throw new Error(`LLM 请求失败：HTTP ${res.status} ${text.slice(0, 200)}`);
      }

      const body = (await res.json()) as CompletionBody;
      const text = body.choices?.[0]?.message?.content ?? "";
      return { text, usage: body.usage };
    } catch (err) {
      const e = err as Error;
      if (e.name === "AbortError") {
        lastErr = new Error(`LLM 请求 timeout（${timeoutMs}ms 内没有响应）`);
      } else {
        lastErr = e;
      }
      if (attempt < maxRetries) {
        await sleep(Math.min(2000, 200 * 2 ** attempt));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr ?? new Error("LLM 请求失败：未知原因");
}
