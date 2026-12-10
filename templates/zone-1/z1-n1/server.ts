/**
 * z1-n1 · 手写一个 JSON HTTP 服务
 *
 * 目标：不引框架，用 node:http 实现三条路由。
 * 验收点（`npm run check z1-n1`）：
 *   1. GET  /health → 200 {"ok":true,"uptime":<秒>}
 *   2. POST /echo   → 200 {"echo":<请求体对象>,"receivedBytes":<字节数>}
 *   3. POST /echo 收到坏 JSON → 400 {"error":{"message":"..."}}
 *   4. 未知路由 → 404，且响应体也是 JSON
 *   5. GET /echo 不能当成合法请求（应 404 或 405）
 *
 * 三个容易卡住的点：
 *   - req 本身是 Readable 流，`for await (const chunk of req)` 就能读完。
 *   - receivedBytes 要用 Buffer.byteLength，不是 string.length（中文差异很大）。
 *   - JSON.parse 一定要 try/catch，否则一个坏请求能让进程崩掉。
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/** 请求体上限，防止一次上传把内存打爆。 */
const MAX_BODY = 64 * 1024;

/** 读完整请求体，返回原文和字节数。 */
async function readBody(req: IncomingMessage): Promise<{ text: string; bytes: number }> {
  // TODO 1: 用 for await 把 req 的 chunk 收进数组，累加 bytes，超过 MAX_BODY 就抛错。
  //         最后返回 { text: Buffer.concat(chunks).toString("utf8"), bytes }
  throw new Error("还没实现 readBody");
}

/** 统一的 JSON 响应。 */
function json(res: ServerResponse, status: number, body: unknown): void {
  // TODO 2: 设置 content-type: application/json; charset=utf-8，
  //         content-length 用 Buffer.byteLength 算，然后 res.end(JSON.stringify(body))
  throw new Error("还没实现 json");
}

/**
 * 主 handler。验收会直接 import 这个函数，然后自己起服务打请求。
 */
export function handler(req: IncomingMessage, res: ServerResponse): void {
  // TODO 3: 用 new URL(req.url ?? "/", "http://localhost") 解析路径和方法，实现四条路由。
  //
  // 注意：handler 是同步签名，但内部要 await 读流，
  //       所以用 `void (async () => { ... })()` 包一层。
  void (async () => {
    throw new Error("还没实现路由");
  })();
}
