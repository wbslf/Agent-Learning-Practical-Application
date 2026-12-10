/**
 * 极简 HTTP 工具：零依赖，只用 node:http。
 *
 * 这里只做三件"每个 Agent 服务端都会重复写一遍"的事：
 * 1. 读请求体（带大小上限，防止一次上传把内存打爆）
 * 2. 返回 JSON
 * 3. 走 SSE（Server-Sent Events）逐块写流
 *
 * 刻意不引框架。你在 Zone 1 要练的就是"没有框架遮挡时，这些字节是怎么走"。
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/** 请求体默认上限 1MB。超过就断开，别让陌生请求把进程内存吃光。 */
const DEFAULT_BODY_LIMIT = 1024 * 1024;

export class BodyTooLargeError extends Error {
  constructor(limit: number) {
    super(`request body exceeds ${limit} bytes`);
    this.name = "BodyTooLargeError";
  }
}

/** 读完整请求体。JSON 解析失败时抛 SyntaxError，调用方负责转成 400。 */
export async function readJsonBody<T = unknown>(
  req: IncomingMessage,
  limit = DEFAULT_BODY_LIMIT,
): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > limit) {
      // 不能只 return，连接里还有数据没读完，会留一个半开连接。
      req.destroy();
      throw new BodyTooLargeError(limit);
    }
    chunks.push(buf);
  }

  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) throw new SyntaxError("empty request body");
  return JSON.parse(text) as T;
}

export function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  headers: Record<string, string> = {},
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

export function sendError(
  res: ServerResponse,
  status: number,
  message: string,
  extra: Record<string, unknown> = {},
): void {
  sendJson(res, status, { error: { message, type: "invalid_request_error", ...extra } });
}

/**
 * SSE 流。openai SDK 的流式响应依赖 `data: {...}\n\n` 这个格式，
 * 最后必须以 `data: [DONE]` 收尾。
 */
export function openSse(res: ServerResponse, headers: Record<string, string> = {}): SseWriter {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    // 关掉 nginx 之类反向代理的缓冲，否则流式会变成"最后一次性吐出"。
    "x-accel-buffering": "no",
    ...headers,
  });
  return new SseWriter(res);
}

export class SseWriter {
  private closed = false;
  private readonly res: ServerResponse;

  constructor(res: ServerResponse) {
    this.res = res;
  }

  /** 写一条 data 事件。对象会被 JSON 序列化。 */
  data(payload: unknown): void {
    if (this.closed) return;
    const text = typeof payload === "string" ? payload : JSON.stringify(payload);
    this.res.write(`data: ${text}\n\n`);
  }

  comment(text: string): void {
    if (this.closed) return;
    this.res.write(`: ${text}\n\n`);
  }

  /** 结束流。调用后所有写入变成 no-op，避免 ERR_STREAM_WRITE_AFTER_END。 */
  end(): void {
    if (this.closed) return;
    this.closed = true;
    this.res.write("data: [DONE]\n\n");
    this.res.end();
  }

  get isClosed(): boolean {
    return this.closed;
  }
}

/** 按真实时间节奏吐出数组元素，模拟 token 逐个到达。 */
export async function drip<T>(
  items: T[],
  everyMs: number,
  onItem: (item: T, index: number) => boolean | void,
): Promise<void> {
  for (let i = 0; i < items.length; i++) {
    const keepGoing = await new Promise<boolean | void>((resolve) => {
      setTimeout(() => resolve(onItem(items[i] as T, i)), everyMs);
    });
    if (keepGoing === false) return;
  }
}
