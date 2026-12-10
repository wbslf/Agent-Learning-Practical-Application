/**
 * z0-n2 · 对象与数组
 *
 * 新东西只有一个：**对象是一堆「名字 → 值」**，数组是一排「按顺序排的值」。
 * 现实里的数据几乎都是「一个数组，里面装一堆对象」——订单、消息、检索结果，都是这个形状。
 *
 * 本关真正的主题是两条纪律：
 *   a) 缺的字段要有默认值（qty 没给就按 1 件算），否则会算出 NaN。
 *   b) **不要改别人传进来的数组**。要变就返回一个新的。
 *      这条纪律在后面的并发、缓存、Agent 重试里会反复救你。
 *
 * 现在的状态：四个函数都能跑，但都有问题。跑一遍看看输出。
 * 验收：npm run check z0-n2
 */
import { pathToFileURL } from "node:url";

/** 一件货。qty 后面的问号表示「这个字段可以没有」。 */
export type Item = { name: string; price: number; qty?: number };

/** 总价：每件的价格 × 件数，件数没写就按 1。 */
export function total(items: Item[]): number {
  let sum = 0;
  for (const item of items) {
    // TODO 1：现在只算了价格，没乘件数。红烧肉买两件应该算两件的钱。
    //         件数可能没写（undefined），要用 ?? 给它一个默认值 1。
    sum += item.price;
  }
  return sum;
}

/** 取出所有名字，返回一个**新数组**。 */
export function namesOf(items: Item[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    // TODO 2：现在放进去的是整个对象被 String() 之后的结果，长这样 "[object Object]"。
    //         应该放 item.name。
    out.push(String(item));
  }
  return out;
}

/** 价格不低于 min 的货，贵的排前面。 */
export function expensive(items: Item[], min: number): Item[] {
  // TODO 3：两件事都没做。
  //         a) 先只留下 price >= min 的那些（filter）
  //         b) 再按价格从高到低排（sort，记得给比较函数，否则是按字符串排）
  //         注意：排序要在 filter 出来的新数组上做，别把原数组的顺序搞乱。
  return items;
}

/** 给每件货补上件数，返回新数组。 */
export function withQty(items: Item[]): Item[] {
  // TODO 4：现在直接改了传进来的对象。跑一下试跑区，看最后一行「原数组还是原样」。
  //         正确做法：返回一个新数组，里面的元素是 {...item, qty: item.qty ?? 1}。
  for (const item of items) {
    item.qty = item.qty ?? 1;
  }
  return items;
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
  console.log(`总价：${total(cart)} 元（正确答案是 97）`);
  console.log("名字：", namesOf(cart));
  console.log("10 元以上的：", expensive(cart, 10).map((i) => i.name));
  console.log("补上件数后：", withQty(cart));
  console.log("原数组还是原样：", cart.map((i) => i.qty), "← 应该还是 [2, undefined, 3]");
}
