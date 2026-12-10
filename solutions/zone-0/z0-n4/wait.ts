/**
 * z0-n4 · 等待与并发（async / await）
 *
 * 这一关是整个副本里最重要的一关。想通了，后面 Zone 1 到 Zone 6 全部轻松一半。
 *
 * 一句话：**JS 只有一个线程，但「等」的时候它不会傻站着**。
 * 你 await 一个 100 毫秒的定时器，这 100 毫秒里别的代码照样能跑。
 * 所以「一个一个等」（串行）和「一起等」（并发）耗时差好几倍。
 *
 * 两条死规则（记下来就行）：
 *   1. async 函数一定返回 Promise —— 也就是说它返回的是「一会儿才会有结果的东西」，
 *      不是结果本身。想拿到结果必须 await。
 *   2. 在 for 循环里 await，等于串行。想让它们一起跑，先把 Promise 攒成一个数组，
 *      再 Promise.all 它。
 *
 * 本关要修的就是第 2 条：parallel 现在写错了，看着像并发其实是串行。
 *
 * 验收：npm run check z0-n4
 */
import { pathToFileURL } from "node:url";

/**
 * 等 ms 毫秒，然后把 value 交回去。
 *
 * new Promise((resolve) => {...}) 的意思是：这个盒子现在没有值，
 * 等哪天有人调用 resolve(值)，盒子里就有值了。
 * 所以 setTimeout 到点后调 resolve，await 那边就能拿到。
 */
export function delay<T>(ms: number, value: T): Promise<T> {
  return new Promise<T>((resolve) => {
    setTimeout(() => resolve(value), ms);
  });
}

/** 一串数的处理方式：等 v 毫秒，返回 v × 10。 */
async function work(v: number): Promise<number> {
  return await delay(v, v * 10);
}

export type BatchResult = { values: number[]; ms: number };

/** 一个一个来：总耗时是每个之和。 */
export async function sequential(values: number[]): Promise<BatchResult> {
  const started = Date.now();
  const out: number[] = [];
  for (const v of values) {
    out.push(await work(v)); // 每一轮都等到结果才进下一轮
  }
  return { values: out, ms: Date.now() - started };
}

/** 一起来：总耗时接近最慢的那一个。 */
export async function parallel(values: number[]): Promise<BatchResult> {
  const started = Date.now();
  // 先 map 出一堆「还没开始的 Promise」，此时 4 个定时器全部已经开跑，
  // 然后 Promise.all 一起等。返回的顺序**永远和输入一致**，不是完成顺序。
  const out = await Promise.all(values.map((v) => work(v)));
  return { values: out, ms: Date.now() - started };
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const values = [40, 40, 40, 40];
  const seq = await sequential(values);
  const par = await parallel(values);
  console.log(`4 项各 40ms：串行 ${seq.ms}ms，并发 ${par.ms}ms`);
  console.log("串行的结果：", seq.values, "并发的：", par.values);
  console.log("---");
  // 想体验「并发没生效」是什么样：把 parallel 里的 Promise.all 那行
  // 改成 for 循环 + await，再跑一次，看耗时怎么变。
}
