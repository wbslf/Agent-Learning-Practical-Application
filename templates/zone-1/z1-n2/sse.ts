/**
 * z1-n2 · 手写 SSE 流式输出
 *
 * 目标：把一段文字逐块吐给客户端。
 * 验收点（`npm run check z1-n2`）：
 *   1. 每块是 `data: {"delta":"<词>"}`，全部拼起来等于原文
 *   2. 最后一行是 `data: [DONE]`
 *   3. content-type 是 text/event-stream
 *   4. 首块要在 300ms 内到达（别攒完再发）
 *
 * 关键细节：
 *   - 每条消息必须以**两个**换行结尾（"\n\n"）。
 *   - 写完 header 立刻 write 一个注释行 `: open\n\n`，能马上触发 flush。
 *   - 每个 chunk 前检查 res.writableEnded，避免客户端断开后写入报错。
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
  // TODO 2: 立刻 res.write(": open\n\n") 触发 flush
  //
  // TODO 3: 遍历 words，逐条写 `data: ${JSON.stringify({delta: w})}\n\n`
  //         每块之间 await sleep(delay)；写之前检查 res.writableEnded / res.destroyed
  //
  // TODO 4: 收尾写 `data: [DONE]\n\n` 然后 res.end()
  throw new Error("还没实现 streamWords");
}
