/**
 * z0-n9 · 把代码拆成两个文件（export / import）
 *
 * 这个文件是「用别人的那个」。
 *
 * 现实中的做法：算面积的知识只该存在一个地方（shapes.ts），
 * 别的地方要用就 import 过来，不复制。
 * 复制粘贴的代码最危险 —— 某天你改了 shapes.ts 的公式，忘了改这份副本，
 * 两个页面的数字就对不上了，而且**不会有任何报错**。
 *
 * 这一关还有一条本地规矩：**import 路径要写 .ts 后缀**。
 * 因为我们是用 Node 直接跑 TypeScript，Node 找文件时要看真实文件名。
 * 你可以故意把 .ts 删掉跑一次，看看它报什么错 —— 那个错很难猜，先见一次有好处。
 *
 * 验收：npm run check z0-n9
 */
import { pathToFileURL } from "node:url";
import { area, nameOf, type Shape } from "./shapes.ts";

/** 面积保留两位小数。 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 一句话描述：形状名 + 面积。 */
export function describe(shape: Shape): string {
  return `${nameOf(shape)} 面积 ${round2(area(shape))}`;
}

/** 所有形状面积之和。 */
export function totalArea(list: Shape[]): number {
  return round2(list.reduce((sum, shape) => sum + area(shape), 0));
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
}
