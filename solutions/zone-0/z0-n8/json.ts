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
 *   2. JSON.parse 遇到坏文本会抛错，所以生产代码里一定要包 try/catch。
 *   3. {...obj} 只是浅拷贝：嵌套的那层还是同一个对象。想要真的复制一份，
 *      最省事的写法就是 JSON 往返一次（会丢掉函数、undefined、Date 变字符串）。
 *
 * 验收：npm run check z0-n8
 */
import { pathToFileURL } from "node:url";

/** 对象 → 文本。 */
export function encode(value: unknown): string {
  return JSON.stringify(value);
}

/** 文本 → 对象。坏文本抛错，并把原文前几十个字贴出来方便你定位。 */
export function decode(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`这段文本不是合法 JSON：${reason}\n原文开头：${text.slice(0, 40)}`);
  }
}

/** 真的复制一份：改副本不会影响原件，嵌套层也不会。 */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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
  console.log("浅拷贝改副本，原件也被改了：", original.inner.retries);
  console.log("深拷贝再试：", deep.inner.retries);

  try {
    decode("{这不是 JSON}");
  } catch (err) {
    console.log("错误示范：", err instanceof Error ? err.message : err);
  }
}
