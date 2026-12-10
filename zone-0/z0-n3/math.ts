/**
 * z0-n3 · 函数与返回值（以及「边界情况」）
 *
 * 新东西：**函数是「你给它几个值，它还你一个值」**。
 *
 * 本关真正的主题是另一件事：**边界情况**。
 * 正常输入谁都会写，线上出事全出在「空、零、负数、很大」这四种输入上。
 *
 * 现在的状态：三个函数正常输入都对，边界输入全错。
 * 跑 `npm run try z0-n3` 挨个看输出，特别是最后两行。
 *
 * 验收：npm run check z0-n3
 */
import { pathToFileURL } from "node:url";

/** 把 n 夹在 [min, max] 之间。 */
export function clamp(n: number, min: number, max: number): number {
  // TODO 1：现在只管了下界，不管上界。clamp(99, 0, 10) 会给你 99。
  //         提示：Math.max(n, min) 先抬到不低于 min，外面再套一层 Math.min 压到不超过 max。
  return Math.max(n, min);
}

/**
 * 平均值。**空数组必须返回 null**。
 *
 * 为什么不返回 0：0 也是一个真实的平均值（nums=[0] 的时候就是 0），
 * 「没有平均值」和「平均值是 0」必须能区分开。
 * 为什么不是 NaN：NaN 会一路静默传播，等你看到界面上写着 "NaN%" 时已经隔了八百层调用。
 */
export function average(nums: number[]): number | null {
  // TODO 2：现在空数组会算出 NaN（0 / 0）。先判断长度，是 0 就 return null。
  let sum = 0;
  for (const n of nums) sum += n;
  return sum / nums.length;
}

/**
 * 算百分比，保留一位小数，末尾的 .0 去掉。whole 小于等于 0 时返回 "—"。
 *
 * 要求长这样：
 *   percent(1, 2) → "50%"      （不是 "50.0%"）
 *   percent(1, 3) → "33.3%"
 *   percent(1, 1) → "100%"
 *   percent(0, 5) → "0%"
 *   percent(1, 0) → "—"        （不是 "Infinity%"）
 */
export function percent(part: number, whole: number): string {
  // TODO 3：现在 1/3 会给你一长串 33.33333333333333%，1/0 会给你 Infinity%。
  //         要用 .toFixed(1) 保留一位，再判断结尾是不是 ".0" 把它去掉。
  //         别忘了 whole <= 0 的时候直接返回 "—"。
  return (part / whole) * 100 + "%";
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(clamp(5, 0, 10), clamp(-1, 0, 10), clamp(99, 0, 10), "← 最后一个应该是 10");
  console.log("平均：", average([1, 2, 3]), "空数组：", average([]), "← 应该是 null");
  console.log(percent(1, 2), percent(1, 3), percent(1, 1), percent(0, 5));
  console.log("除以 0：", percent(1, 0), " ← 应该是「—」，而不是 Infinity%");
}
