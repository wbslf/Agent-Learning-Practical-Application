/**
 * z1-boss · BOSS 战：带流式输出的 LLM 代理端点
 *
 * 真实场景：浏览器不该直接拿 key 调上游。中间隔一个你自己的端点，
 * 它负责注入 key、转发流、兜住错误。
 *
 * 契约：
 *   POST /api/chat   body: { messages: ChatMessage[] }
 *   → 200 text/event-stream，逐块 data: {"delta":"..."}，最后 data: [DONE]
 *   → 400 请求体不合法
 *   → 429 上游限流（自己写人话，别透传上游错误体）
 *   → 502 上游挂了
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

interface ChatMessage {
  role: string;
  content: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createChatProxy(opts: ProxyOptions): Handler {
  const { baseUrl, apiKey, model = "mock-gpt-4o-mini", timeoutMs = 15_000 } = opts;

  return (req, res) => {
    void (async () => {
      if (req.method !== "POST") {
        respondJson(res, 405, { error: { message: "只支持 POST" } });
        return;
      }

      // 1) 读并校验请求体
      let body: { messages?: ChatMessage[] };
      try {
        body = await readJson(req);
      } catch {
        respondJson(res, 400, { error: { message: "请求体不是合法 JSON" } });
        return;
      }
      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        respondJson(res, 400, { error: { message: "缺少 messages（非空数组）" } });
        return;
      }

      // 2) 客户端断开时，把上游也一起掐掉，否则连接会泄漏
      const upstreamCtl = new AbortController();
      let clientGone = false;
      res.on("close", () => {
        if (!res.writableEnded) {
          clientGone = true;
          upstreamCtl.abort();
        }
      });

      const timer = setTimeout(() => upstreamCtl.abort(), timeoutMs);
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;

      try {
        // 3) 先确认上游可以连上并且不是错误码 —— 这一步必须在写 header 之前
        const upstream = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({ model, messages: body.messages, stream: true }),
          signal: upstreamCtl.signal,
        });

        if (!upstream.ok) {
          const status = upstream.status;
          // 不透传上游错误体：内部细节不该出现在浏览器控制台里
          const message =
            status === 429
              ? "上游限流了，请稍后再试"
              : status === 401 || status === 403
                ? "上游鉴权失败（服务端配置问题）"
                : "上游服务暂时不可用";
          respondJson(res, status === 429 ? 429 : 502, { error: { message } });
          return;
        }

        // 4) 正常路径：写 SSE 头，把上游字节流按块转出来
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        });

        await forwardSse(upstream, res, clientGone);
      } catch (err) {
        const e = err as Error;
        if (clientGone) return; // 客户端自己走的，不算错误
        if (e.name === "AbortError") {
          if (!res.headersSent) respondJson(res, 504, { error: { message: "上游响应超时" } });
          return;
        }
        if (!res.headersSent) respondJson(res, 502, { error: { message: "连不上上游服务" } });
      } finally {
        clearTimeout(timer);
        if (!res.writableEnded && !res.destroyed) res.end();
      }
    })();
  };
}

/**
 * 把上游的 SSE 流转成"我们自己的 SSE 格式"再吐出去。
 *
 * 这里刻意**重建**了一遍事件，而不是原样 pipe：
 * 上游的 chunk 结构、字段名可能和你要对外暴露的契约不一致，
 * 中间过一层就相当于一个防腐层。真实项目里这一步迟早要做。
 */
async function forwardSse(upstream: Response, res: ServerResponse, clientGone: boolean): Promise<void> {
  if (!upstream.body) {
    res.write("data: [DONE]\n\n");
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;

  while (true) {
    if (clientGone || res.destroyed) {
      await reader.cancel().catch(() => {});
      return;
    }
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const payload = line.slice(6).trim();
      if (payload === "[DONE]") {
        sawDone = true;
        continue;
      }
      const delta = extractDelta(payload);
      if (delta.length > 0) {
        res.write(`data: ${JSON.stringify({ delta })}\n\n`);
      }
    }
  }

  void sawDone;
  res.write("data: [DONE]\n\n");
}

function extractDelta(payload: string): string {
  try {
    const obj = JSON.parse(payload) as {
      delta?: string;
      choices?: { delta?: { content?: string } }[];
    };
    if (typeof obj.delta === "string") return obj.delta;
    return obj.choices?.[0]?.delta?.content ?? "";
  } catch {
    return "";
  }
}

async function readJson(req: IncomingMessage): Promise<{ messages?: ChatMessage[] }> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) throw new SyntaxError("empty");
  return JSON.parse(text) as { messages?: ChatMessage[] };
}

function respondJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

export { sleep };
