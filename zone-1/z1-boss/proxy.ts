/**
 * z1-boss · BOSS 战：带流式输出的 LLM 代理端点
 *
 * 真实场景：浏览器不该直接拿 key 调上游。中间隔一个你自己的端点，
 * 它负责注入 key、转发流、兜住错误。
 *
 * 契约（`npm run check z1-boss`）：
 *   POST /api/chat   body: { messages: ChatMessage[] }
 *   → 200 text/event-stream，逐块 data: {"delta":"..."}，最后 data: [DONE]
 *   → 400 请求体不合法（缺 messages / 坏 JSON）
 *   → 429 上游限流：自己写人话，**别透传上游原始错误体**
 *   → 502 上游挂了
 *
 * 三个必须处理的边界：
 *   1. 上游是流的时候不要 await 整个 response 再转发，那样流式就没了。
 *   2. 上游非 2xx 时不能把它的错误体照抄给你的客户端（可能含内部信息）。
 *   3. 客户端断开（res 的 close 事件）时要把上游请求也 abort 掉，否则漏连接。
 */
import type { IncomingMessage, ServerResponse } from "node:http";

export interface ProxyOptions {
  /** 上游 base，例如 http://127.0.0.1:8000/v1 */
  baseUrl: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

export function createChatProxy(opts: ProxyOptions): Handler {
  const { baseUrl, apiKey, model = "mock-gpt-4o-mini", timeoutMs = 15_000 } = opts;

  return (req, res) => {
    void (async () => {
      // TODO 1: 校验 method 是 POST
      // TODO 2: 读请求体（流式收 chunk 再 JSON.parse），坏 JSON → 400
      //         缺 messages 或不是非空数组 → 400
      // TODO 3: 建 AbortController，挂 res.on("close") 在客户端断开时 abort 上游
      // TODO 4: fetch 上游 `${baseUrl}/chat/completions`，body 带 { model, messages, stream: true }
      //         - 上游非 2xx：按状态码返回 429/502，**自己写错误文案**，不要透传上游 body
      // TODO 5: 上游正常：先 res.writeHead(200, SSE 头)，然后把上游字节流解析成
      //         `data: {"delta":"..."}\n\n` 逐块写出去，最后写 data: [DONE]
      //         提示：用 upstream.body.getReader() + TextDecoder，按 "\n\n" 切事件
      throw new Error("还没实现 createChatProxy 内部逻辑");
    })();
  };
}
