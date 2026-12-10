/**
 * z0-n5 · 报错与 try / catch
 *
 * 报错不是「失败了」，是「出事了，这是线索」。会看报错的人，调试速度快十倍。
 *
 * 本关学三件事：
 *   1. throw new Error("说清楚发生了什么") —— 主动报错。
 *   2. try / catch —— 接住别人抛的错，决定是兜住还是往上交。
 *   3. **NaN 陷阱**：JS 里把一段不像数字的文字转数字，不会报错，会给你 NaN。
 *      NaN 是「Not a Number」的缩写，但它本身的类型偏偏是 number。
 *      它一旦混进计算就永远污染下去，而且不抛错、不打日志，
 *      最后你在界面上看到 "NaN" 的时候已经离出事点很远了。
 *      所以**转换之后必须自己检查**，这就是本关的核心。
 *
 * 现在的状态：三个函数都不检查，坏数据会静默变成 NaN 一路流下去。
 * 跑 `npm run try z0-n5` 看第 2 行。
 *
 * 验收：npm run check z0-n5
 */
import { pathToFileURL } from "node:url";

/** 把文本转成数字。转不了就抛错，错误信息里要带上原文。 */
export function toNumber(text: string): number {
  // TODO 1：现在直接 Number 一下就算完了。要改成：
  //   a) 先 trim() 去掉两头空格（" 3.5 " 应该能转成 3.5）
  //   b) 空字符串要抛错 —— Number("") 是 0，这是最坑的一种「静默正确」
  //   c) 转完用 Number.isFinite 检查，不是有限数就抛错，错误信息里带上原文
  //      顺便试一下：Number("abc")、Number("12px")、Number(" ") 分别是什么？
  return Number(text);
}

export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

/** 跟 toNumber 一样，但不抛错 —— 把结果装在盒子里交回来。 */
export function safeToNumber(text: string): ParseResult {
  // TODO 2：try / catch 的结构已经搭好了，但 toNumber 现在不抛错，
  //         所以永远走 ok: true 那条。等 TODO 1 改完，这里自然就对了。
  //         注意 catch 里不要写 `catch {}` 什么都不做 —— 那等于把线索扔了。
  try {
    return { ok: true, value: toNumber(text) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** 批量转换。只要有一个坏的，就抛错，并且说清是第几个坏的。 */
export function toNumbers(list: string[]): number[] {
  // TODO 3：现在根本不检查，坏数据变成 NaN 混进数组。
  //         要求：任何一项转不了就抛错，错误信息里要有「第 N 个」这样的位置提示
  //         （N 从 1 数起，人话）。想想为什么要有位置：不写位置，用户拿到一句
  //         「不是合法数字」，得自己一个个试哪条数据坏了。
  return list.map((text) => Number(text));
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(toNumber("12"), toNumber(" 3.5 "));
  console.log("看看 NaN 的陷阱：", Number("abc"), Number(""), Number("12px"), Number(" ") + 1);
  console.log("  ↑ 这四个是 NaN / 0 / NaN / 1 —— 全都不会报错，全都能污染后面所有计算");
  console.log("安全版：", safeToNumber("12"), safeToNumber("abc"));
  console.log("批量：", toNumbers(["1", "2", "x"]), "← 里面混了一个 NaN，而且没人告诉你");
}
