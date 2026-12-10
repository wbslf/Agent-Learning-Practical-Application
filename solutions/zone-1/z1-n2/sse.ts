/**
 * z1-n2 · 手写 SSE 流式响应
 *
 * 模型逐字返回内容靠的就是这个。要求逐块吐，并且首块延迟必须小 ——
 * 如果一次性 flush，你会在 UI 上看到"转圈 3 秒然后一大坨"。
 *
 * 交付物：导出 streamWords(res, words, opts)，把 words 逐个以 SSE 写出。
 * 契约：
 *   - 每个词一条 `data: {"delta":"<词>"}`
 *   - 结束必须发 `data: [DONE]`
 *   - 首块要在 200ms 内到达（别在开头攒 buffer）
 *   - 客户端提前断开时不能抛 unhandled 错误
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

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
  });
  // 立刻 flush 头部 + 一个注释行，让客户端马上进入流式状态
  res.write(": open\n\n");

  for (const w of words) {
    if (res.writableEnded || res.destroyed) return;
    res.write(`data: ${JSON.stringify({ delta: w })}\n\n`);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
  }

  if (!res.writableEnded && !res.destroyed) {
    res.write("data: [DONE]\n\n");
    res.end();
  }
}
