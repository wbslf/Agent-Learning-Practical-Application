/**
 * z0-n3 · 函数与返回值（以及「边界情况」）
 *
 * 新东西：**函数是「你给它几个值，它还你一个值」**。
 * 参数（定义时写的名字）和实参（调用时传的值）是两回事，但初学阶段混着叫也没关系。
 *
 * 本关真正的主题是另一件事：**边界情况**。
 * 正常输入谁都会写，线上出事全出在「空、零、负数、很大」这四种输入上。
 * 下面每个函数都至少有一个边界要你想清楚，想不清楚就去看它的注释。
 *
 * 验收：npm run check z0-n3
 */
import { pathToFileURL } from "node:url";

/** 把 n 夹在 [min, max] 之间。 */
export function clamp(n: number, min: number, max: number): number {
  // 先夹下界再夹上界，顺序反了就是错的（想想 min=0,max=10,n=-5）。
  return Math.min(Math.max(n, min), max);
}

/**
 * 平均值。空数组返回 null。
 *
 * 为什么不返回 0：0 也是一个真实的平均值（nums=[0] 的时候就是 0），
 * 「没有平均值」和「平均值是 0」必须能区分开，否则报表上会多出一堆假的 0。
 * 为什么不是 NaN：NaN 会一路静默传播，等你看到界面上写着 "NaN%" 时已经隔了八百层调用。
 */
export function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  let sum = 0;
  for (const n of nums) sum += n;
  return sum / nums.length;
}

/**
 * 算百分比，保留一位小数，末尾的 .0 去掉。whole 小于等于 0 时返回 "—"。
 *
 * 为什么这里要特判：part/whole 在 whole=0 时是 Infinity 或 NaN，
 * 直接往界面上写就是 "Infinity%" —— 用户看不懂，你也查不出为啥。
 */
export function percent(part: number, whole: number): string {
  if (whole <= 0) return "—";
  const fixed = ((part / whole) * 100).toFixed(1);
  // "50.0" 要变成 "50"，"33.3" 不动。
  return (fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed) + "%";
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(clamp(5, 0, 10), clamp(-1, 0, 10), clamp(99, 0, 10));
  console.log("平均：", average([1, 2, 3]), "空数组：", average([]));
  console.log(percent(1, 2), percent(1, 3), percent(1, 1), percent(0, 5));
  console.log("除以 0：", percent(1, 0), " ← 不是 Infinity%，是「没法算」");
}
