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
 * 验收：npm run check z0-n5
 */
import { pathToFileURL } from "node:url";

/** 把文本转成数字。转不了就抛错，错误信息里要带上原文。 */
export function toNumber(text: string): number {
  const trimmed = text.trim();
  // 先挡空字符串：Number("") 是 0，这就是最坑的一种「静默正确」。
  if (trimmed === "") {
    throw new Error(`"${text}" 是空字符串，不是数字`);
  }
  const n = Number(trimmed);
  // Number.isFinite 同时挡掉 NaN 和 Infinity。
  // 注意 "12px" 也是 NaN —— Number 只认「整串都是数字」。
  if (!Number.isFinite(n)) {
    throw new Error(`"${text}" 不是合法数字（Number 转出来是 ${String(n)}）`);
  }
  return n;
}

export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

/** 跟 toNumber 一样，但不抛错 —— 把结果装在盒子里交回来。 */
export function safeToNumber(text: string): ParseResult {
  try {
    return { ok: true, value: toNumber(text) };
  } catch (err) {
    // catch 到的东西类型是 unknown：JS 允许 throw 任何值，不一定是 Error。
    // 所以要先问一句「你是 Error 吗」。什么都不做只写 `catch {}` 是最坏的习惯，
    // 那等于把线索扔了 —— 现场什么都没有，只剩一句「就是不工作」。
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** 批量转换。只要有一个坏的，就抛错，并且说清是第几个坏的。 */
export function toNumbers(list: string[]): number[] {
  return list.map((text, index) => {
    try {
      return toNumber(text);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // 重新抛一个带位置的错。用户看到「第 2 个」才知道去改哪一行数据，
      // 只看到「不是合法数字」他就得自己一个个找。
      throw new Error(`第 ${index + 1} 个（下标 ${index}）有问题：${reason}`);
    }
  });
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(toNumber("12"), toNumber(" 3.5 "));
  console.log("看看 NaN 的陷阱：", Number("abc"), Number(""), Number("12px"), Number(" ") + 1);
  console.log("安全版：", safeToNumber("12"), safeToNumber("abc"));
  try {
    toNumbers(["1", "2", "x"]);
  } catch (err) {
    console.log("批量转换报的错：", err instanceof Error ? err.message : err);
  }
}
