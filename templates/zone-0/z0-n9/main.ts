/**
 * z0-n9 · 把代码拆成两个文件（export / import）
 *
 * 这个文件是「用别人的那个」。
 *
 * 现状：底部有一份和 shapes.ts 里一模一样的面积计算 —— 复制粘贴来的。
 * 你要做的事就是把这份重复的删掉，改成从 shapes.ts import 过来。
 *
 * 为什么这件事重要：重复的代码最危险。某天你改了 shapes.ts 的公式，
 * 忘了改这份副本，两个页面的数字就对不上了，而且**不会有任何报错**。
 * 把重复的东西搬到一个地方、到处引用，这个动作叫「重构」：
 * 行为不变，结构变好。
 *
 * 这一关还有一条本地规矩：**import 路径要写 .ts 后缀**。
 * 因为我们是用 Node 直接跑 TypeScript，Node 找文件时要看真实文件名。
 * 你可以故意把 .ts 删掉跑一次，看看它报什么错 —— 那个错很难猜，先见一次有好处。
 *
 * 验收：npm run check z0-n9
 */
import { pathToFileURL } from "node:url";

// TODO 1：把上面这一行改成从 shapes.ts 拿东西：
//         import { area, nameOf, type Shape } from "./shapes.ts";
//         注意 type Shape 是「只要类型，不要代码」，它和 area 可以写在同一行。
import type { Shape } from "./shapes.ts";

/** 面积保留两位小数。 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 一句话描述：形状名 + 面积。 */
export function describe(shape: Shape): string {
  // TODO 2：把 kindWord 换成 shapes.ts 里的 nameOf，rawArea 换成 area。
  return `${kindWord(shape)} 面积 ${round2(rawArea(shape))}`;
}

/** 所有形状面积之和。 */
export function totalArea(list: Shape[]): number {
  // TODO 3：同样，把 rawArea 换成 area。
  return round2(list.reduce((sum, shape) => sum + rawArea(shape), 0));
}

// ============================================================
// 下面这一段是「复制粘贴」的产物 —— 和 shapes.ts 里的完全重复。
// TODO 4：上面两处改完之后，把下面这两个函数整个删掉。
//         删完跑一遍，输出应该一个字都不变。这就是重构该有的样子。
// ============================================================

function rawArea(shape: Shape): number {
  if (shape.kind === "circle") {
    return Math.PI * shape.r * shape.r;
  }
  return shape.w * shape.h;
}

function kindWord(shape: Shape): string {
  return shape.kind === "circle" ? "圆形" : "矩形";
}

// ============================================================
// 试跑区
// ============================================================
const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(describe({ kind: "circle", r: 1 }));
  console.log(describe({ kind: "rect", w: 2, h: 3 }));
  console.log(
    "总面积：",
    totalArea([
      { kind: "rect", w: 2, h: 3 },
      { kind: "circle", r: 2 },
    ]),
  );
  console.log("---");
  console.log("如果上面的数字都对，那你的重构就成功了（重构前后输出必须一样）。");
}
