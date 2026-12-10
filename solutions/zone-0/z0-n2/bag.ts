/**
 * z0-n2 · 对象与数组
 *
 * 新东西只有一个：**对象是一堆「名字 → 值」**，数组是一排「按顺序排的值」。
 * 现实里的数据几乎都是「一个数组，里面装一堆对象」——订单、消息、检索结果，都是这个形状。
 *
 * 本关最重要的不是语法，是两条纪律：
 *   a) 缺的字段要有默认值（qty 没给就按 1 件算），否则会算出 NaN。
 *   b) **不要改别人传进来的数组**。要变就返回一个新的。
 *      这条纪律在后面的并发、缓存、Agent 重试里会反复救你。
 *
 * 验收：npm run check z0-n2
 */
import { pathToFileURL } from "node:url";

/** 一件货。qty 后面的问号表示「这个字段可以没有」。 */
export type Item = { name: string; price: number; qty?: number };

/** 总价：每件的价格 × 件数，件数没写就按 1。 */
export function total(items: Item[]): number {
  let sum = 0;
  for (const item of items) {
    // ?? 的意思是「左边是 undefined 或 null 就用右边」。
    // 不能用 ||：qty 是 0 的时候 || 会把 0 当假值换成 1。
    sum += item.price * (item.qty ?? 1);
  }
  return sum;
}

/** 取出所有名字。注意返回的是一个**新数组**。 */
export function namesOf(items: Item[]): string[] {
  return items.map((item) => item.name);
}

/** 价格不低于 min 的货，贵的排前面。 */
export function expensive(items: Item[], min: number): Item[] {
  // filter 先造一个新数组，再在那个新数组上排序 —— 原数组的元素顺序不受影响。
  return items
    .filter((item) => item.price >= min)
    .sort((a, b) => b.price - a.price);
}

/** 给每件货补上件数，返回新数组，原数组一个字节都不动。 */
export function withQty(items: Item[]): Item[] {
  // {...item, qty: ...} 是「复制这个对象，然后把 qty 覆盖掉」。
  // 直接写 item.qty = 1 会改到调用方的数据，那是最难查的一类 bug。
  return items.map((item) => ({ ...item, qty: item.qty ?? 1 }));
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const cart: Item[] = [
    { name: "红烧肉", price: 38, qty: 2 },
    { name: "米饭", price: 3 },
    { name: "冰可乐", price: 6, qty: 3 },
  ];
  console.log("购物车：", cart);
  console.log(`总价：${total(cart)} 元（红烧肉 38×2 + 米饭 3×1 + 可乐 6×3 = 97）`);
  console.log("名字：", namesOf(cart));
  console.log("10 元以上的：", expensive(cart, 10).map((i) => i.name));
  console.log("补上件数后：", withQty(cart));
  console.log("原数组还是原样：", cart.map((i) => i.qty));
}
