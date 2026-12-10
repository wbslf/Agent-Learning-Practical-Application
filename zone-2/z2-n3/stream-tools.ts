/**
 * z2-n3 · 流式响应里的工具调用（拼接增量 JSON）
 *
 * 流式时 tool_call 是碎片到达的：第一片有 id + name，之后每片是 arguments 的一段。
 * 每次 delta 就 JSON.parse 一定崩——第一片通常只有 `{"ci`。
 *
 * 验收点（`npm run check z2-n3`）：
 *   1. ToolCallAccumulator 能把碎片拼成完整参数
 *   2. 文本增量正确累积（null 要忽略）
 *   3. 从真实 SSE 流里能读出工具调用
 *   4. 纯文本流式也走得通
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

  addDelta(_delta: {
    content?: string | null;
    tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
  }): void {
    // TODO 2: content 非空就 +=；
    //         tool_calls 里：id/name 有值就赋值，arguments 用 += 拼接（这是字符串片段！）
    throw new Error("还没实现 addDelta");
  }

  snapshot(): StreamResult {
    // TODO 3: 按 index 排序后返回 { text, toolCalls }
    throw new Error("还没实现 snapshot");
  }
}

export async function streamWithTools(opts: StreamOptions): Promise<StreamResult> {
  // TODO 4: POST ${baseUrl}/chat/completions，body 加 stream: true
  //         res.body.getReader() + TextDecoder，按 "\n\n" 切事件，
  //         每行 data: 后的 JSON 解析出 choices[0].delta，喂给 acc.addDelta
  //         最后 buffer 里剩下的不完整片段直接丢弃（它不是错误）
  throw new Error("还没实现 streamWithTools");
}
