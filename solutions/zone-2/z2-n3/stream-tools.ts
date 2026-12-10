/**
 * z2-n3 · 流式 + 工具调用（最难的一处协议细节）
 *
 * 流式时工具调用不是"一条 JSON"给你的，而是分片到达：
 *   第一次 delta 里有 id + name，之后每次只有 arguments 的一段字符串。
 * 你必须把那些碎片拼回一个完整 JSON，再解析。
 *
 * 很多人在这里踩坑的方式是"每次 delta 就 JSON.parse 一次"——必然失败，
 * 因为第一片通常只有 `{"ci`。
 *
 * 交付物：streamWithTools(opts) → Promise<{ text, toolCalls }>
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

/**
 * 解析 SSE 流的一行 data，把增量累积起来。
 *
 * 单独抽成纯函数是为了能测：给定一批 delta 片段，验证拼出来的结果对不对。
 */
export class ToolCallAccumulator {
  private text = "";
  private calls = new Map<number, StreamedToolCall>();

  addDelta(delta: {
    content?: string | null;
    tool_calls?: {
      index?: number;
      id?: string;
      function?: { name?: string; arguments?: string };
    }[];
  }): void {
    if (typeof delta.content === "string" && delta.content.length > 0) {
      this.text += delta.content;
    }

    for (const tc of delta.tool_calls ?? []) {
      // index 缺失时按 0 处理：单工具场景下真实服务也常省略
      const idx = tc.index ?? 0;
      const existing = this.calls.get(idx) ?? { id: "", name: "", arguments: "" };
      if (tc.id) existing.id = tc.id;
      if (tc.function?.name) existing.name += tc.function.name;
      if (tc.function?.arguments) existing.arguments += tc.function.arguments;
      this.calls.set(idx, existing);
    }
  }

  snapshot(): StreamResult {
    return {
      text: this.text,
      toolCalls: [...this.calls.entries()].sort(([a], [b]) => a - b).map(([, v]) => v),
    };
  }
}

export async function streamWithTools(opts: StreamOptions): Promise<StreamResult> {
  const { baseUrl, apiKey, model = "mock-gpt-4o-mini", messages, tools, timeoutMs = 20_000 } = opts;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "text/event-stream",
  };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages, tools, stream: true }),
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`流式请求失败：HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    if (!res.body) throw new Error("响应没有 body，不能流式读取");

    const acc = new ToolCallAccumulator();
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      // SSE 事件以空行分隔；最后一段可能不完整，留在 buffer 里
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";

      for (const part of parts) {
        const dataLine = part.split("\n").find((l) => l.startsWith("data: "));
        if (!dataLine) continue;
        const payload = dataLine.slice(6).trim();
        if (payload === "[DONE]") continue;

        let parsed: { choices?: { delta?: Parameters<ToolCallAccumulator["addDelta"]>[0] }[] };
        try {
          parsed = JSON.parse(payload) as typeof parsed;
        } catch {
          // 半片数据不该被当成错误整个丢掉，跳过这一条继续读
          continue;
        }
        const delta = parsed.choices?.[0]?.delta;
        if (delta) acc.addDelta(delta);
      }
    }

    return acc.snapshot();
  } finally {
    clearTimeout(timer);
  }
}
