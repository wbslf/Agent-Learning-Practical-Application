/**
 * z0-n9 · 把代码拆成两个文件（export / import）
 *
 * 这个文件是「被使用的那个」。它已经写好了，不用改。
 *
 * 新东西：**一个文件可以被另一个文件拿去用**。
 * 导出（export）的东西别人才看得见；没写 export 的变量、函数，是那个文件私有的。
 *
 * 你可以试一件事：把下面某个 export 删掉，然后跑
 *   npm run try z0-n9
 * 会看到一个 `does not provide an export named 'area'` 之类的错。
 * 这就是「没导出」的样子 —— 见一次，以后认得快。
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
  console.log("单独跑 shapes.ts 只能看这两个函数：");
  console.log(area({ kind: "rect", w: 2, h: 3 }), nameOf({ kind: "circle", r: 1 }));
  console.log("想看拼起来的效果，跑 npm run try z0-n9（它会跑 main.ts）");
}
