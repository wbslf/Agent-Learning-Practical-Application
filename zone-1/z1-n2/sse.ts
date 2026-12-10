/**
 * z1-n2 · 手写 SSE 流式输出
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 用 ChatGPT 时，字是一个一个蹦出来的，不是等一整段才算完。
 * 那个效果用的技术就叫 SSE（Server-Sent Events）。
 *
 * 它的原理土得可爱：**服务器不回一个完整的响应，而是回一段，不关连接，再回一段，再不关…**
 * 浏览器每收到一段就画一段。整个机制就是「一条连接上，不停地写小段文字」。
 *
 * 为什么非要流式？算一个回答要 10 秒。
 *   非流式：用户盯着空白 10 秒，以为卡死了，然后一下子看到全部。
 *   流式：  200 毫秒后开始出字，用户一直在读，感觉快得多。
 * 实际总耗时一样，但体验天差地别。这是「感知性能」的经典案例。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   SSE / text/event-stream
 *                     一种「服务器持续推送」的协议。约定了每段数据的格式必须是
 *                     `data: <内容>` 然后**两个换行**。两个换行就是分段的标记。
 *                     （GLOSSARY 第 4 类 · SSE）
 *
 *   ServerResponse    你要写回去的响应对象（z1-n1 见过）。这里它的用法变了：
 *                     往常你 write 一次就 end，这里要 write 很多次才 end。
 *
 *   res.writeHead     写响应头。头一旦发出就不能改了，所以必须在写第一块数据之前设好。
 *
 *   res.write(...)    往连接里塞一段字节。它可能被 Node 缓冲住不发 ——
 *                     所以要配合 flush（冲刷）才能立刻到客户端。
 *
 *   flush             把缓冲区里的东西立刻推出去。Node 在 HTTP 里没有直接的 flush 方法，
 *                     但写一个**注释行**（以 `:` 开头的行）是一个常用技巧，它能逼出一次发送。
 *
 *   res.writableEnded 这个响应是不是已经结束了。客户端提前关页面后它就是 true，
 *                     这时再 write 会抛错，所以要检查。
 *
 *   res.destroyed     连接是不是已经被彻底掐断了。比 writableEnded 更底层一点。
 *
 *   delayMs / sleep   等一小会儿。这里用它来模拟「模型一个字一个字生成」的节奏。
 *
 *   [DONE]            一个约定的结束标记。OpenAI 的流式接口就是用 `data: [DONE]` 收尾，
 *                     客户端看到它就知道「结束了，别再等了」。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z1-n2`）
 *   1. 每块是 `data: {"delta":"<词>"}`，全部拼起来等于原文
 *   2. 最后一行是 `data: [DONE]`
 *   3. content-type 是 text/event-stream
 *   4. 首块要在 300ms 内到达（别攒完再发）
 *
 * 【关键细节】
 *   - 每条消息必须以**两个**换行结尾（"\n\n"）。一个换行不算，客户端会一直等下一半。
 *   - 写完 header 立刻 write 一个注释行 `: open\n\n`，能马上触发 flush。
 *   - 每个 chunk 前检查 res.writableEnded，避免客户端断开后写入报错。
 *
 * 【做完这一关你应该能回答】
 *   · 如果每条消息只写一个 \n 会怎样？（客户端粘包，把两条当一条）
 *   · 为什么不能先把 20 个词拼成一个大字符串再 write？（那就退化成非流式了）
 * ══════════════════════════════════════════════════════════════════
 */
import type { ServerResponse } from "node:http";

export interface StreamOpts {
  /** 每块之间间隔毫秒，默认 20 */
  delayMs?: number;
}

export async function streamWords(
  res: ServerResponse,
  words: string[],
  opts: StreamOpts = {},
): Promise<void> {
  const delay = opts.delayMs ?? 20;

  // TODO 1: res.writeHead(200, {...}) 设置 SSE 头：
  //   content-type: text/event-stream; charset=utf-8
  //   cache-control: no-cache, no-transform
  //   connection: keep-alive
  //
  //   no-cache 是给**中间层**看的：CDN、nginx 看到它就别缓存这段响应，
  //   否则用户可能拿到上一次的流。no-transform 同理：别压缩、别改写。
  //
  // TODO 2: 立刻 res.write(": open\n\n") 触发 flush
  //
  //   以 ":" 开头的是一个注释行，客户端会忽略它。它的唯一作用是
  //   「让 Node 立刻把 header 和这一小段推出去」—— 否则浏览器要等缓冲区攒够才收到。
  //
  // TODO 3: 遍历 words，逐条写 `data: ${JSON.stringify({delta: w})}\n\n`
  //         每块之间 await sleep(delay)；写之前检查 res.writableEnded / res.destroyed
  //
  //   用 JSON.stringify 而不是直接拼字符串，是因为一个词里可能有引号或换行 ——
  //   直接拼会让客户端解析失败（这个坑在 z2-n3 会再来一次）。
  //
  // TODO 4: 收尾写 `data: [DONE]\n\n` 然后 res.end()
  //
  //   end() 之后这条连接就关了。少了 [DONE]，客户端会一直挂在那儿等下一块，
  //   表现出来就是「回答打完了，但界面一直在转圈」。
  throw new Error("还没实现 streamWords");
}
