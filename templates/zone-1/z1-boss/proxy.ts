/**
 * z1-boss · BOSS 战：带流式输出的 LLM 代理端点
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 把前三关拼起来，做一个真东西：一个「中间人」端点。
 *
 * 为什么需要中间人？因为你的 API key 绝对不能发给浏览器。
 * 打开开发者工具就能看到所有请求，key 一旦到了前端，等于公开了。
 * 所以真实架构永远是：
 *
 *     浏览器 → 你自己的服务（注入 key）→ 模型服务商
 *
 * 你自己的这个服务就叫「代理」（proxy）。它做三件事：
 *   1. 收浏览器的消息，补上 key，转发给上游
 *   2. 上游是流式的，所以要**一边收一边转**，不能等收完再转（等完就变非流式了）
 *   3. 上游出错时，把错误翻译成人话再给浏览器 —— 不能照抄上游的原始错误
 *
 * 这一关的难点全在"边界"上，不在主流程。主流程写出来只有十几行。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   proxy / 代理        中间人。字面意思就是替别人转发。
 *
 *   createChatProxy     一个「工厂函数」：你给它配置，它返回一个处理函数。
 *                       为什么这么写而不直接写 handler？因为验收要起多个实例、
 *                       连不同的上游。工厂函数让每个实例都有自己的配置。
 *                       （GLOSSARY 第 1 类 · 函数 / 返回值）
 *
 *   Handler 类型         `(req, res) => void` 的别名。就是个类型标签，不用深究。
 *
 *   upstream / 上游      你转发请求的那一方。这里指模型服务商。
 *   下游 / 客户端        发请求给浏览器 / 你的前端。
 *
 *   AbortController     中断开关（z1-n3 用过）。这里用在两个方向：
 *                       向上游发请求时带着它，客户端一断开就 ctl.abort()，
 *                       免得上游还在生成、你的连接已经没人要了，白烧 token。
 *
 *   res.on("close")     响应关闭事件。用户关掉页面 / 刷新 / 断网时触发。
 *                       这是「清理资源」的唯一时机，漏了就会漏连接。
 *
 *   ReadableStream / getReader()
 *                       上游响应体的逐块读取接口。upstream.body 是个流，
 *                       .getReader() 拿到一个「我来一块读一块」的把手。
 *
 *   TextDecoder        把字节解码成文字。流是一块一块字节，直接当字符处理会切坏汉字
 *                     （z0-n7 的坑）。TextDecoder 的 { stream: true } 参数就是为了
 *                     处理「一块结束时还剩半个字符」这种情况。
 *
 *   SSE                 服务器持续推送（z1-n2 写过）。
 *
 *   透传 / pass-through  一个字不改地转发。本关明确**不许**对错误体透传。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【契约】（`npm run check z1-boss`）
 *   POST /api/chat   body: { messages: ChatMessage[] }
 *   → 200 text/event-stream，逐块 data: {"delta":"..."}，最后 data: [DONE]
 *   → 400 请求体不合法（缺 messages / 坏 JSON）
 *   → 429 上游限流：自己写人话，**别透传上游原始错误体**
 *   → 502 上游挂了
 *
 * 【三个必须处理的边界】
 *   1. 上游是流的时候不要 await 整个 response 再转发，那样流式就没了。
 *   2. 上游非 2xx 时不能把它的错误体照抄给你的客户端（可能含内部信息）。
 *      用户不需要看到 "upstream quota exceeded for org-xxx"，那是给运维看的。
 *   3. 客户端断开（res 的 close 事件）时要把上游请求也 abort 掉，否则漏连接。
 *
 * 【做完这一关你应该能回答】
 *   · 如果直接把 key 放前端，最坏的后果是什么？（有人拿你的 key 跑一晚上账单）
 *   · 为什么上游 429 不应该原样返回给浏览器？（上游的错误体常常带内部组织 ID、配额详情）
 * ══════════════════════════════════════════════════════════════════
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
      //         不是 POST 就 405（或 404）。顺手也校验路径是 /api/chat。
      // TODO 2: 读请求体（流式收 chunk 再 JSON.parse），坏 JSON → 400
      //         缺 messages 或不是非空数组 → 400
      //         这两条是「用户错了」，所以是 400，而且错误文案要说清哪里错。
      // TODO 3: 建 AbortController，挂 res.on("close") 在客户端断开时 abort 上游
      //         ⚠️ 注意别漏了：这个监听器在正常结束时也会触发，
      //            所以要判断「是不是正常完成的」再决定要不要 abort。
      // TODO 4: fetch 上游 `${baseUrl}/chat/completions`，body 带 { model, messages, stream: true }
      //         - 上游非 2xx：按状态码返回 429/502，**自己写错误文案**，不要透传上游 body
      //         429 → 你自己的 429；其他非 2xx（比如 500）→ 502（「上游坏了」比「我坏了」准确）
      // TODO 5: 上游正常：先 res.writeHead(200, SSE 头)，然后把上游字节流解析成
      //         `data: {"delta":"..."}\n\n` 逐块写出去，最后写 data: [DONE]
      //         提示：用 upstream.body.getReader() + TextDecoder，按 "\n\n" 切事件
      //
      //         具体节奏是：
      //           ① 攒文字：decoder.decode(value, { stream: true })
      //           ② 缓冲区里按 "\n\n" 切开，切出来的每个完整事件单独处理
      //           ③ 每个事件里取出以 "data: " 开头的那行
      //           ④ 是 "[DONE]" 就停；否则 JSON.parse 后取 choices[0].delta.content
      //           ⑤ 有内容就写成 `data: ${JSON.stringify({delta: 内容})}\n\n`
      //
      //         ⚠️ 剩下的不完整部分（最后一段没凑够 \n\n 的）要留在缓冲区里等下一块，
      //            不能直接丢掉 —— 这就是流式解析最容易写错的地方。
      throw new Error("还没实现 createChatProxy 内部逻辑");
    })();
  };
}
