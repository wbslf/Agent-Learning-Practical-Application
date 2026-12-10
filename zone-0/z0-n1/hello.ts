/**
 * z0-n1 · 打印与字符串
 *
 * 这一关只学一件事：**字符串就是一串字符**。
 * 你可以把它拼起来（+ 或者 ${}）、重复、用换行符连成一整块。
 *
 * 每一关都按同样的四步练：
 *   1. 跑一遍           npm run try z0-n1
 *   2. 改一个数字        把试跑区里 line("-", 20) 的 20 改成 5，再跑
 *   3. 删一行            把 greet 里的 return 删掉，再跑 —— 看报错长什么样，再改回来
 *   4. 最后才动手改 TODO
 *
 * 现在的状态：三处都不对，但能跑（不会崩）。
 * 验收：npm run check z0-n1
 */
import { pathToFileURL } from "node:url";

/** 跟一个人打招呼，格式必须是「你好，名字！」。 */
export function greet(name: string): string {
  // TODO 1：现在拼出来的少了结尾那个「！」，而且中间用的是半角逗号。
  //         要求是中文全角的「，」和「！」。
  //         顺便试试改成模板字符串（反引号）：`你好，${name}！` 更清楚。
  return "你好，" + name;
}

/** 画一条由 char 重复 times 次组成的线。 */
export function line(char: string, times: number): string {
  // TODO 2：现在不管传几，都只返回 1 个字符。
  //         字符串有个方法能让它自己重复 N 次，去 GLOSSARY.md 里搜「repeat」。
  return char;
}

/** 跟一群人打招呼，每人一行。三个人就要三行，中间用换行符 \n 隔开。 */
export function greetAll(names: string[]): string {
  // TODO 3：现在只返回第一个人。
  //         提示：先对每个名字调用 greet，再用 join("\n") 连起来。
  //         names 是空数组的时候，结果必须是空字符串 ""。
  return names[0] ?? "";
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
