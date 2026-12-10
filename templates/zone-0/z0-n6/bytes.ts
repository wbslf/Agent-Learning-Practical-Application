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
 * 现在的状态：全都在用 .length，也就是「UTF-16 单元数」，既不是字节也不是字符。
 * 跑 `npm run try z0-n6` 看那张对照表。
 *
 * 验收：npm run check z0-n6
 */
import { pathToFileURL } from "node:url";

/** 这段文字 UTF-8 编码后有几个字节。 */
export function bytesOf(s: string): number {
  // TODO 1：现在返回的是 s.length。中文和 emoji 会算错。
  //         提示：Buffer 是 Node 里「一串字节」的类型，它有个 byteLength。
  return s.length;
}

/** 这段文字有几个「人眼看到的字符」。 */
export function charsOf(s: string): number {
  // TODO 2：现在也是 s.length，emoji 会被算成 2。
  //         提示：把字符串放进方括号里展开（[...s]），它就变成「真正的字符数组」了。
  return s.length;
}

/** 把三个数字一次说清，方便对照。这个不用改，它会自动跟着上面两个变。 */
export function explain(s: string): { chars: number; utf16: number; bytes: number } {
  return { chars: charsOf(s), utf16: s.length, bytes: bytesOf(s) };
}

/**
 * 按字节截断，绝不出半个字符。
 *
 * 要求：
 *   truncateBytes("红烧肉", 4) → "红"     （「红」3 字节，再来一个「烧」就 6 字节超了）
 *   truncateBytes("红烧肉", 3) → "红"
 *   truncateBytes("红烧肉", 2) → ""        （一个字都放不下，那就一个都不给）
 *   truncateBytes("红烧肉", 100) → "红烧肉"
 *   truncateBytes("a😀", 4) → "a"          （a 1 字节 + 😀 4 字节 = 5 > 4）
 */
export function truncateBytes(s: string, max: number): string {
  // TODO 3：现在用 slice(0, max) 按字符切，跟字节数完全不是一回事，
  //         而且 max 是字节数的时候，切出来的东西可能超长。
  //         正确思路：一个字符一个字符往里加，每加一个就累计它的字节数，
  //         一旦要超过 max 就停手。这样永远不会切坏一个字。
  return s.slice(0, max);
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  for (const s of ["abc", "中", "红烧肉", "😀", "a😀b"]) {
    const e = explain(s);
    console.log(`"${s}"  字符 ${e.chars} · UTF-16 ${e.utf16} · 字节 ${e.bytes}`);
  }
  console.log("---");
  console.log(`"红烧肉" 截到 4 字节：`, JSON.stringify(truncateBytes("红烧肉", 4)), "← 应该只剩「红」");
  console.log(`截到 2 字节：`, JSON.stringify(truncateBytes("红烧肉", 2)), "← 应该一个字都不剩");
}
