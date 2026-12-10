/**
 * z0-n7 · 流（数据是一块一块来的）
 *
 * 你可能以为「收到一段文字」是一次到齐的。不是。
 * 网络传过来的东西是**一块一块（chunk）**到你手上的，中间还随时可能在
 * 一个汉字的三个字节中间断开。Zone 1 那台手写服务器就是靠这个道理工作的。
 *
 * 关键动作只有两步：
 *   1. 把每一块**原样存进 Buffer 数组**（Buffer 就是一段字节）。
 *   2. 全部收完之后 **Buffer.concat 起来，最后只 toString 一次**。
 *
 * 为什么不能边收边 `text += chunk.toString()`？
 * 因为某一块可能正好切在汉字中间，那一刻它在 UTF-8 里是不完整的，
 * toString 会把它变成 "�"（替换字符），而且**再也救不回来了**。
 *
 * 现在的状态：就是那个错误做法。跑 `npm run try z0-n7`，看最后一行多了什么。
 *
 * 验收：npm run check z0-n7
 */
import { pathToFileURL } from "node:url";

export type Collected = { text: string; bytes: number; chunks: number };

/** 把一个「一块一块吐字节」的东西收成完整的一段文字。 */
export async function collect(source: AsyncIterable<Uint8Array>): Promise<Collected> {
  // TODO 1：现在边收边转字符串，切在汉字中间就坏了。
  //         改成：把每块塞进一个数组（记得统一成 Buffer），收完之后
  //         Buffer.concat(数组).toString("utf8")，只转一次。
  let text = "";
  let chunks = 0;
  for await (const piece of source) {
    text += piece.toString("utf8");
    chunks += 1;
  }

  // TODO 2：bytes 现在给的是「字符数」，应该是真实字节数。
  //         每收到一块就把这一块的字节数累加起来（Buffer 的 .length 就是字节数）。
  return { text, bytes: text.length, chunks };
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const { Readable } = await import("node:stream");

  // 造一段故意在汉字中间切开的流：第 4 个字节落在「烧」的三个字节里。
  const full = Buffer.from("红烧肉的做法", "utf8");
  const chopped = Readable.from([full.subarray(0, 4), full.subarray(4)]);

  console.log("原文是「红烧肉的做法」，一共", full.length, "字节");
  console.log("分两块送来，第 4 个字节正好切在「烧」中间");
  console.log("收下来的结果：", await collect(chopped));
  console.log("  ↑ text 里应该有替换字符 �，bytes 也不对");
}
