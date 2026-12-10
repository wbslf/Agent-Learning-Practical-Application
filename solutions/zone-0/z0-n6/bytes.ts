/**
 * z0-n6 · 字符 vs 字节
 *
 * 这一关只讲一个事实，但它会一直跟着你：
 *
 *   **你看到的「字」和电脑存的「字节」不是一回事。**
 *
 * "中".length 是 1，但它在 UTF-8 里占 3 个字节。
 * "😀".length 是 2（JS 用 UTF-16 数，一个 emoji 占两个单元），但它占 4 个字节。
 *
 * 为什么必须分清：
 *   - content-length 头、上传大小限制、数据库字段长度 → 按**字节**
 *   - 截断标题、数几个字 → 按**字符**
 *   把两者混用，结果就是「限制 10 个字的标题，用户打三个 emoji 就炸了」，
 *   或者更常见的：按字节截断，最后一个汉字被切成两半，界面出现 "红�"。
 *
 * 验收：npm run check z0-n6
 */
import { pathToFileURL } from "node:url";

/** 这段文字 UTF-8 编码后有几个字节。 */
export function bytesOf(s: string): number {
  // Buffer 就是「一串字节」。byteLength 不真的创 Buffer，只算长度。
  return Buffer.byteLength(s, "utf8");
}

/** 这段文字有几个「人眼看到的字符」。 */
export function charsOf(s: string): number {
  // s.length 数的是 UTF-16 单元，emoji 会被算成 2。
  // [...s] 会把字符串按真正的 Unicode 字符拆开。
  return [...s].length;
}

/** 把三个数字一次说清，方便对照。 */
export function explain(s: string): { chars: number; utf16: number; bytes: number } {
  return { chars: charsOf(s), utf16: s.length, bytes: bytesOf(s) };
}

/**
 * 按字节截断，绝不切坏字符。
 *
 * 思路：一个字符一个字符往里加，加一个就算一下累计字节，
 * 一旦要超过 max 就停手 —— 这样永远不会把一个字符切一半。
 */
export function truncateBytes(s: string, max: number): string {
  if (max <= 0) return "";
  let used = 0;
  let out = "";
  for (const ch of s) {
    const size = Buffer.byteLength(ch, "utf8");
    if (used + size > max) break;
    used += size;
    out += ch;
  }
  return out;
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  for (const s of ["abc", "中", "红烧肉", "😀", "a😀b"]) {
    const e = explain(s);
    console.log(`"${s}"  字符 ${e.chars} · UTF-16 ${e.utf16} · 字节 ${e.bytes}`);
  }
  console.log("---");
  console.log(`"红烧肉" 截到 4 字节：`, JSON.stringify(truncateBytes("红烧肉", 4)), "← 只剩「红」");
  console.log(`截到 2 字节：`, JSON.stringify(truncateBytes("红烧肉", 2)), "← 一个字都放不下");
  console.log("对比一下错误做法 s.slice：", JSON.stringify("红烧肉".slice(0, 2)), "← 看最后那个字符");
}
