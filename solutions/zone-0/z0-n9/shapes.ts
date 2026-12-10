/**
 * z0-n9 · 把代码拆成两个文件（export / import）
 *
 * 新东西：**一个文件可以被另一个文件拿去用**。
 * 导出（export）的东西别人才看得见；没写 export 的变量、函数，是那个文件私有的。
 *
 * 本关的起点很有意思：main.ts 里有一份和 shapes.ts 一模一样的面积计算，
 * 是「复制粘贴」的产物。你的任务是把这份重复的删掉，改成 import 过来用。
 * 因为重复的代码最危险 —— 某天你改了 shapes.ts 的公式，忘了改 main.ts 里那份，
 * 两个页面的数字就对不上了，而且没有任何报错。
 *
 * 这一关还有一条本地规矩：**import 路径要写 .ts 后缀**。
 * 因为我们是用 Node 直接跑 TypeScript，Node 找文件时要看真实文件名。
 * 你可以故意把 .ts 删掉跑一次，看看它报什么错 —— 那个错很难猜，先见一次有好处。
 *
 * 这个文件是「被使用的那个」。
 *
 * 验收：npm run check z0-n9
 */
import { pathToFileURL } from "node:url";

/** 形状只有两种。kind 决定了该读哪些字段。 */
export type Shape =
  | { kind: "circle"; r: number }
  | { kind: "rect"; w: number; h: number };

/** 算面积。圆用 πr²，矩形用 长×宽。 */
export function area(shape: Shape): number {
  if (shape.kind === "circle") {
    return Math.PI * shape.r * shape.r;
  }
  return shape.w * shape.h;
}

/** 给人看的名字。 */
export function nameOf(shape: Shape): string {
  return shape.kind === "circle" ? "圆形" : "矩形";
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  // 这里得用 node:url 那套判断，所以这个文件单独跑也能试
  console.log("单独跑 shapes.ts 只能看这两个函数：");
  console.log(area({ kind: "rect", w: 2, h: 3 }), nameOf({ kind: "circle", r: 1 }));
  console.log("想看拼起来的效果，跑 npm run try z0-n9（它会跑 main.ts）");
}
