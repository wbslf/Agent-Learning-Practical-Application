/**
 * z1-n3 · 不用 SDK，手写 LLM 调用
 *
 * 目标：自己拼 HTTP 请求，把容错也写进去。验收用本地 mock 服务，不需要任何 key。
 * 验收点（`npm run check z1-n3`）：
 *   1. 源码里不能 import openai / @anthropic
 *   2. 一次正常调用能拿到 text
 *   3. 请求体格式正确（mock 会校验 model 和 messages）
 *   4. 遇到 429 会重试，最终成功（且请求次数不超过 maxRetries+1）
 *   5. 超时会抛错，message 里带 timeout
 *
 * 真的要处理的细节：
 *   - 端点 = `${baseUrl}/chat/completions`（baseUrl 已经带 /v1 了，别再拼一遍）
 *   - 429 会带 retry-after 头，优先读它
 *   - AbortController + setTimeout 做超时，finally 里 clearTimeout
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

export async function chatOnce(opts: ChatOpts): Promise<ChatResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    messages,
    timeoutMs = 10_000,
    maxRetries = 2,
  } = opts;

  // TODO 1: 拼出 endpoint，准备 headers（有 apiKey 就加 authorization: Bearer xxx）
  //
  // TODO 2: 写重试循环 for (attempt = 0; attempt <= maxRetries; attempt++)
  //   每一轮：
  //     - 建 AbortController，setTimeout(() => ctl.abort(), timeoutMs)
  //     - fetch(endpoint, { method:'POST', headers, body: JSON.stringify({model, messages, stream:false}), signal })
  //     - 非 2xx 时：429/401/5xx 且还有重试次数 → 等一会儿 continue
  //                 否则 throw new Error(`LLM 请求失败：HTTP ${res.status} ...`)
  //     - 成功时取 body.choices[0].message.content 返回
  //     - catch 到 AbortError 要转成 message 含 "timeout" 的错误
  //     - finally 里 clearTimeout
  //
  // TODO 3: 循环结束后 throw 最后一次错误
  throw new Error("还没实现 chatOnce");
}
