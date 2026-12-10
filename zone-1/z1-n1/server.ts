/**
 * z1-n1 · 手写一个 JSON HTTP 服务
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 你在浏览器里打开一个网址，背后是这样一件事：
 *   浏览器发一段文字过来 → 某个程序看完，决定回什么 → 写一段文字回去。
 *
 * 平时这件事被 Express / Next.js 这些框架藏起来了。这一关把框架拿掉，
 * 让你自己写那段「看完决定回什么」的代码。写完你会突然明白：
 * 框架帮你做的那些事，其实一共就三步。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   IncomingMessage   客户端的「请求」。名字唬人，其实就是「浏览器发来的那段东西」。
 *                     关键点：它是个**流**——数据一块一块到的，不是一次到齐。
 *                     为什么？因为上传一个 1GB 文件时，不能先全部塞进内存。
 *                     （GLOSSARY 第 4 类 · 流 / chunk）
 *
 *   ServerResponse    你用来回话的那个东西。往它身上 write 就是在往浏览器送字节。
 *
 *   Readable          一个「可以一块一块读」的东西的统称。req 是它的一个实例。
 *                     `for await (const chunk of req)` 就是在说：等下一块来，来一块我处理一块。
 *
 *   req.url           请求的路径部分，比如 "/health" 或 "/echo?x=1"。
 *
 *   handler           处理函数。名字不重要，重要的是它就是「看完决定回什么」那段代码。
 *
 *   async / await     用来等一件事做完。（GLOSSARY 第 2 类）
 *                     ⚠️ 本关有个反直觉的地方：handler 本身是**同步**函数（不是 async），
 *                     因为 Node 的 http 模块期望你这样写。但你内部要 await 读流，
 *                     所以用 `void (async () => { ... })()` 在外面套一层。
 *                     这一行是本关最容易看不懂的地方，先照抄，第 4 条验收点会告诉你为什么。
 *
 *   Buffer            一串字节。（GLOSSARY 第 3 类）
 *                     "12".length 是 2（字符），但 "中文".length 是 2 而字节数是 6。
 *                     收 body 时必须先攒字节，最后才转文字 —— 否则会切坏汉字（z0-n7 就是这个坑）。
 *
 *   status / 状态码    200 = 成功，400 = 你发的数据有问题，404 = 地址不存在，500 = 服务端崩了。
 *                     （GLOSSARY 第 4 类 · 状态码）
 *
 *   JSON.parse / JSON.stringify
 *                     文本 ↔ 对象 的互转。（z0-n8 练过：undefined 会消失、坏文本会抛错）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z1-n1`）
 *   1. GET  /health → 200 {"ok":true,"uptime":<秒>}
 *   2. POST /echo   → 200 {"echo":<请求体对象>,"receivedBytes":<字节数>}
 *   3. POST /echo 收到坏 JSON → 400 {"error":{"message":"..."}}
 *   4. 未知路由 → 404，且响应体也是 JSON
 *   5. GET /echo 不能当成合法请求（应 404 或 405）
 *
 * 【三个容易卡住的点】
 *   - req 本身是 Readable 流，`for await (const chunk of req)` 就能读完。
 *   - receivedBytes 要用 Buffer.byteLength，不是 string.length（中文差异很大）。
 *   - JSON.parse 一定要 try/catch，否则一个坏请求能让进程崩掉。
 *
 * 【做完这一关你应该能回答】
 *   · 为什么不能 `const body = await req.text()` 这么简单？（Node 原生没有这个方法）
 *   · 忘了设 content-length 会怎样？（客户端不知道该读多少，可能一直等）
 * ══════════════════════════════════════════════════════════════════
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/** 请求体上限，防止一次上传把内存打爆。 */
const MAX_BODY = 64 * 1024;

/** 读完整请求体，返回原文和字节数。 */
async function readBody(req: IncomingMessage): Promise<{ text: string; bytes: number }> {
  // TODO 1: 用 for await 把 req 的 chunk 收进数组，累加 bytes，超过 MAX_BODY 就抛错。
  //         最后返回 { text: Buffer.concat(chunks).toString("utf8"), bytes }
  //
  //         照这个顺序想：
  //           ① 准备一个空数组 chunks 和一个数字 bytes = 0
  //           ② for await (const c of req) { chunks.push(c); bytes += c.length }
  //           ③ 循环里顺便判断 bytes > MAX_BODY 就 throw
  //           ④ return { text: Buffer.concat(chunks).toString("utf8"), bytes }
  //
  //         ⚠️ 别在循环里 toString —— 一块数据可能正好切在汉字中间（z0-n7 的坑）。
  //         ⚠️ c 的类型是 Buffer | string，统一成 Buffer 再处理。
  throw new Error("还没实现 readBody");
}

/** 统一的 JSON 响应。 */
function json(res: ServerResponse, status: number, body: unknown): void {
  // TODO 2: 设置 content-type: application/json; charset=utf-8，
  //         content-length 用 Buffer.byteLength 算，然后 res.end(JSON.stringify(body))
  //
  //         三步：
  //           ① const s = JSON.stringify(body)
  //           ② res.writeHead(status, { "content-type": "...", "content-length": Buffer.byteLength(s) })
  //           ③ res.end(s)
  //
  //         charset=utf-8 不能省：少了它，客户端可能按 GBK 解，中文变乱码。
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
  //
  //         为什么必须是同步签名：node:http 的 createServer 直接把 (req, res) 丢给你，
  //         它不 await 你的返回值。你写成 async，抛的错会变成「没人处理的 Promise 拒绝」，
  //         进程可能直接退出，而且报错里看不出是哪个请求出的问题。
  //
  //         路由的样子：
  //           const url = new URL(req.url ?? "/", "http://localhost")
  //           const path = url.pathname      // "/health"
  //           const method = req.method      // "GET" / "POST"
  //           然后 if / else if 挨个判断，最后 else 就是 404。
  //
  //         /health 的 uptime：process.uptime() 返回秒数（带小数），保留成数字就行。
  void (async () => {
    throw new Error("还没实现路由");
  })();
}
