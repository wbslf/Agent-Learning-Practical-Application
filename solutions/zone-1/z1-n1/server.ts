/**
 * z1-n1 · 手写一个 JSON HTTP 服务
 *
 * 不引框架。你要体会的是：request 是流，response 也是流，
 * 中间那些"看起来自动"的事（读 body、设 header、序列化）其实是手写的。
 *
 * 交付物：导出 createServer() 返回一个已经 listen 的 http.Server 的工厂，
 * 或者导出 handler(req,res) 让验收自己起服务。两种都支持，见下方。
 *
 * 要求（路由）：
 *   GET  /health              → 200 {"ok":true,"uptime":<秒>}
 *   POST /echo                → 200 {"echo":<请求体原文对象>, "receivedBytes":<字节数>}
 *   POST /echo  非 JSON       → 400 {"error":{"message":"..."}}
 *   GET  /nope                → 404 {"error":{"message":"..."}}
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const MAX_BODY = 64 * 1024;

async function readBody(req: IncomingMessage): Promise<{ text: string; bytes: number }> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const c of req) {
    const b = c as Buffer;
    bytes += b.length;
    if (bytes > MAX_BODY) throw new Error("body too large");
    chunks.push(b);
  }
  return { text: Buffer.concat(chunks).toString("utf8"), bytes };
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const s = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(s),
  });
  res.end(s);
}

export function handler(req: IncomingMessage, res: ServerResponse): void {
  void (async () => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/health") {
      json(res, 200, { ok: true, uptime: Math.floor(process.uptime()) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/echo") {
      let body: { text: string; bytes: number };
      try {
        body = await readBody(req);
      } catch {
        json(res, 413, { error: { message: "请求体过大" } });
        return;
      }
      try {
        const parsed = JSON.parse(body.text) as unknown;
        json(res, 200, { echo: parsed, receivedBytes: body.bytes });
      } catch {
        json(res, 400, { error: { message: "请求体不是合法 JSON" } });
      }
      return;
    }

    json(res, 404, { error: { message: `没有这个路由：${req.method} ${url.pathname}` } });
  })();
}

export function createApp(): Promise<import("node:http").Server> {
  const server = createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}
