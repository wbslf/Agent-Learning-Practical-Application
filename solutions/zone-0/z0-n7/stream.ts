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
 * 验收：npm run check z0-n7
 */
import { pathToFileURL } from "node:url";

export type Collected = { text: string; bytes: number; chunks: number };

/** 把一个「一块一块吐字节」的东西收成完整的一段文字。 */
export async function collect(source: AsyncIterable<Uint8Array>): Promise<Collected> {
  const parts: Buffer[] = [];
  let bytes = 0;
  let chunks = 0;

  // for await：等下一块到了再进循环体，收不到了就自动结束。
  for await (const piece of source) {
    // 有的地方给你 Buffer，有的给你 Uint8Array，统一成 Buffer 再处理。
    const buf = Buffer.isBuffer(piece) ? piece : Buffer.from(piece);
    parts.push(buf);
    bytes += buf.length;
    chunks += 1;
  }

  // 只在这一行做「字节 → 文字」的转换，而且是在字节全都齐了之后。
  return { text: Buffer.concat(parts).toString("utf8"), bytes, chunks };
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const { Readable } = await import("node:stream");

  // 造一段故意在汉字中间切开的流：第 4 个字节落在「烧」的三个字节里。
  const full = Buffer.from("红烧肉的做法", "utf8");
  const chopped = Readable.from([full.subarray(0, 4), full.subarray(4)]);

  console.log("总共", full.length, "字节");
  console.log("正确做法（先 concat 再 toString）：", await collect(chopped));

  // 再看错误做法长什么样
  const chopped2 = Readable.from([full.subarray(0, 4), full.subarray(4)]);
  let wrong = "";
  for await (const piece of chopped2) wrong += piece.toString("utf8");
  console.log("错误做法（边收边 toString）：", JSON.stringify(wrong), "← 多了个替换字符");
}
