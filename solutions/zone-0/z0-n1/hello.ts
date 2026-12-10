/**
 * z0-n1 · 打印与字符串
 *
 * 这一关只学一件事：**字符串就是一串字符**。
 * 你可以把它拼起来（+ 或者 ${}）、重复、用换行符连成一整块。
 *
 * 每一关都按同样的四步练：
 *   1. 跑一遍           npm run try z0-n1
 *   2. 改一个数字        把 line("-", 20) 的 20 改成 5，再跑
 *   3. 删一行            把 greet 里的 return 删掉，再跑 —— 看报错长什么样
 *   4. 最后才动手改 TODO
 *
 * 验收：npm run check z0-n1
 */
import { pathToFileURL } from "node:url";

/** 跟一个人打招呼。 */
export function greet(name: string): string {
  // 模板字符串：反引号里的 ${...} 会被换成变量的值。
  // 比 "你好，" + name 好在：不用操心加号漏了、引号配错。
  return `你好，${name}！`;
}

/** 画一条由 char 重复 times 次组成的线。 */
export function line(char: string, times: number): string {
  return char.repeat(times);
}

/** 跟一群人打招呼，每人一行。 */
export function greetAll(names: string[]): string {
  // map 把每个名字变成一句话，join("\n") 把它们用换行符接起来。
  // 空数组 map 出来还是空数组，join 出来是 ""——所以不用特判。
  return names.map((name) => greet(name)).join("\n");
}

// ============================================================
// 下面是「试跑区」：只有你直接 node 运行这个文件时才会执行。
// 被验收脚本 import 的时候不会跑，否则每次检查都会刷一屏输出。
// 这一行先照抄，Zone 1 会解释它到底在干什么。
// ============================================================
const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(greet("阿罗"));
  console.log(line("-", 20));
  console.log(greetAll(["阿罗", "小满", "阿吉"]));
  console.log("---");
  console.log(`一个汉字占几个字节？要看编码。这个字符串有 ${"你好".length} 个字符。`);
}
