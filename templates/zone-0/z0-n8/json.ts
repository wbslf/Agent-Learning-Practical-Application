/**
 * z0-n8 · JSON
 *
 * JSON 是**文本**，不是对象。这两件事必须分开：
 *   对象 {a:1}      → 内存里的东西，能调方法、能嵌套、能循环引用
 *   JSON '{"a":1}'  → 一段字符串，能写进文件、塞进 HTTP body、存进数据库
 *
 * JSON.stringify 负责 对象 → 文本，JSON.parse 负责 文本 → 对象。
 * 所有 Agent 的工具调用参数、模型返回的结构化结果，走的都是这条路。
 *
 * 三个必须知道的坑：
 *   1. undefined 在 JSON 里不存在，stringify 会**直接把它删掉**（不报错）。
 *   2. JSON.parse 遇到坏文本会抛错。生产代码里一定要包 try/catch，
 *      但**绝不能把错误吃掉**（catch 里什么都不做）—— 那等于把线索扔了。
 *   3. {...obj} 只是浅拷贝：嵌套的那层还是同一个对象。想要真的复制一份，
 *      最省事的写法就是 JSON 往返一次。
 *
 * 现在的状态：decode 把错误吃掉了，clone 是浅拷贝。跑 `npm run try z0-n8`。
 *
 * 验收：npm run check z0-n8
 */
import { pathToFileURL } from "node:url";

/** 对象 → 文本。这个已经是对的，不用改。 */
export function encode(value: unknown): string {
  return JSON.stringify(value);
}

/** 文本 → 对象。坏文本必须抛错，而且错误信息里要带上原文片段。 */
export function decode(text: string): unknown {
  // TODO 1：现在 catch 里 return null —— 这是最坏的习惯之一。
  //         输入坏了，调用方只会看到「拿到了 null」，永远不知道是 JSON 写错了、
  //         是被截断了、还是字段不存在。改成抛一个新错误，信息里带上
  //         一段原文（比如前 40 个字），这样看日志的人一眼就知道坏在哪。
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 真的复制一份：改副本不会影响原件，嵌套层也不会。 */
export function clone<T>(value: T): T {
  // TODO 2：现在只是 { ...value }，这是浅拷贝。
  //         试跑区里改了 shallow.inner.retries 之后，原件的 inner 也变了。
  //         改成 JSON 往返一次（先 encode 再 parse），就能真的复制一份。
  //         代价要记住：函数、undefined 会消失，Date 会变成字符串。
  return { ...value };
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  console.log(encode({ a: 1, b: "文字", c: true }));
  console.log("undefined 会消失：", encode({ a: 1, b: undefined }));
  console.log("解回来：", decode('{"a":1,"b":[true,null]}'));

  const original = { name: "配置", inner: { retries: 3 } };
  const shallow = { ...original };
  const deep = clone(original);
  shallow.inner.retries = 99;
  console.log("浅拷贝改副本，原件也被改了：", original.inner.retries, "← 应该是 99，这就是浅拷贝的问题");
  console.log("深拷贝再试：", deep.inner.retries, "← 不管改它多少，原件都不该受影响");
}
