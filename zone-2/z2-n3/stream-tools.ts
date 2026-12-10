/**
 * z2-n3 · 流式响应里的工具调用（拼接增量 JSON）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 把 z1-n2（流式）和 z2-n2（工具调用）放一起，就会出现一个很恶心的现象：
 *
 *   **模型连"调用哪个工具、参数是什么"这件事，也是一个字一个字吐出来的。**
 *
 * 也就是说，参数那段 JSON 到达你手上时是碎的。真实的样子大概是这样：
 *
 *   第一块： {"index":0,"id":"call_a","function":{"name":"run_sql","arguments":"{\"ci
 *   第二块： {"index":0,"function":{"arguments":"ty\":\"北"}}
 *   第三块： {"index":0,"function":{"arguments":"京\"}"}}
 *
 * 你要是每收到一块就 JSON.parse 一下，第一块就崩了 —— 因为 `{"ci` 不是一个完整的 JSON。
 *
 * 所以做法是：**先一块一块攒成字符串，攒完之后只 parse 一次。**
 * 这个思路和 z0-n7（收流时先攒字节再 toString）是同一个道理。
 * 你会在这里第二次遇到"边收边处理"的陷阱——这不是巧合，这是流的本质。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   delta             流式响应里"这一块新增的内容"。文本增量在 choices[0].delta.content，
 *                     工具调用增量在 choices[0].delta.tool_calls。
 *
 *   增量 / incremental 只给"新增的部分"，不给全量。所以要自己累加。
 *
 *   Accumulator / 累加器
 *                     专门负责"把碎片攒成完整东西"的一个类。
 *                     为什么用类不用函数：因为它有状态（攒到哪儿了），
 *                     要在多次调用之间保留。函数每次调用都是全新的。
 *                     （GLOSSARY 第 1 类 · 对象）
 *
 *   index             第几个工具调用。一次可能同时调两个工具，
 *                     碎片会交错着来（0, 1, 0, 1, 0…），所以必须按 index 分开攒。
 *                     ⚠️ 这是本关最容易漏的点：把所有碎片都攒到同一个字符串里，
 *                     两个工具的参数就混成一锅了。
 *
 *   Map               一种"键 → 值"的容器，比普通对象更适合做「按 index 分组」。
 *                     好处是键的顺序稳定、有 has/get/set 这些专门方法。
 *
 *   null 要忽略       delta.content 经常是 null（说明这一块只有工具调用、没有文本）。
 *                     直接 text += null 会得到字符串 "null"，这是最阴的一种错误 ——
 *                     不报错、不崩，只是答案里凭空多出几个 "null"。
 *
 *   TextDecoder       z1-boss 见过：把字节解成文字，{ stream: true } 处理跨块的半个字符。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z2-n3`）
 *   1. ToolCallAccumulator 能把碎片拼成完整参数
 *   2. 文本增量正确累积（null 要忽略）
 *   3. 从真实 SSE 流里能读出工具调用
 *   4. 纯文本流式也走得通
 *
 * 【做完这一关你应该能回答】
 *   · 为什么不能每收到一块就 JSON.parse 参数？（碎片不是合法 JSON）
 *   · 为什么必须按 index 分组？（一次可能同时调多个工具，碎片交错到达）
 * ══════════════════════════════════════════════════════════════════
 */
export interface StreamedToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface StreamResult {
  text: string;
  toolCalls: StreamedToolCall[];
}

export interface StreamOptions {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  messages: unknown[];
  tools?: unknown[];
  timeoutMs?: number;
}

export class ToolCallAccumulator {
  // TODO 1: 用两个字段：text 累积 content，Map<number, StreamedToolCall> 按 index 累积
  //         （index 缺失时按 0 处理）
  //
  //   写成这样就行：
  //     text = "";
  //     private calls = new Map<number, StreamedToolCall>();

  addDelta(_delta: {
    content?: string | null;
    tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
  }): void {
    // TODO 2: content 非空就 +=；
    //         tool_calls 里：id/name 有值就赋值，arguments 用 += 拼接（这是字符串片段！）
    //
    //   ⚠️ content 是 null 时必须跳过。不跳过就会拼出 "nullnullnull"，
    //      而且不报错 —— 你只会看到答案里莫名其妙多几个 null。
    //   ⚠️ arguments 用 += 而不是 = 。= 会把前面攒的全冲掉，只剩最后一片。
    //   ⚠️ id 和 name 只在第一片出现，后面是 undefined，所以只能"有值时才写"，
    //      不能用 = 覆盖（否则会被后面的 undefined 冲掉）。
    throw new Error("还没实现 addDelta");
  }

  snapshot(): StreamResult {
    // TODO 3: 按 index 排序后返回 { text, toolCalls }
    //
    //   为什么排序：Map 的遍历顺序是插入顺序，而插入顺序取决于哪一片先到 ——
    //   工具 1 的碎片先到不代表工具 1 该排在前面。按下标排才和模型的本意一致。
    //   （和 z0-n4 里"结果顺序必须和输入一致"是同一类要求）
    throw new Error("还没实现 snapshot");
  }
}

export async function streamWithTools(opts: StreamOptions): Promise<StreamResult> {
  // TODO 4: POST ${baseUrl}/chat/completions，body 加 stream: true
  //         res.body.getReader() + TextDecoder，按 "\n\n" 切事件，
  //         每行 data: 后的 JSON 解析出 choices[0].delta，喂给 acc.addDelta
  //         最后 buffer 里剩下的不完整片段直接丢弃（它不是错误）
  //
  //   同一个"缓冲区 + 按 \n\n 切"的套路，z1-boss 已经用过一遍了。
  //   差别只在这里要把 delta 交给累加器，而不是直接转发出去。
  //
  //   别忘了 data: [DONE] 要停 —— 它不是 JSON，硬 parse 会抛错。
  throw new Error("还没实现 streamWithTools");
}
