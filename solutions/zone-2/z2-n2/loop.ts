/**
 * z2-n2 · 跑通一次完整的 tool calling 循环
 *
 * 循环的本质就三步，但每一步都有坑：
 *   1. 带 tools 问模型
 *   2. 模型回 tool_calls → 你执行 → 把结果作为 role:"tool" 追加进 messages
 *   3. 再问一次，模型这次给最终答案
 *
 * 关键约束：`tool_call_id` 必须和模型给的那个 id 对应上，否则真实 API 会 400。
 * 这个字段是整条链路里最容易漏的。
 *
 * 交付物：runAgentLoop(opts) → Promise<{ text, steps, messages }>
 */
import type { ToolRegistry } from "./tools.ts";

export interface AgentLoopOptions {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  registry: ToolRegistry;
  userMessage: string;
  maxSteps?: number;
  systemPrompt?: string;
}

export interface AgentStep {
  index: number;
  /** model 想去调工具，还是给了最终答案 */
  kind: "tool_call" | "final";
  toolName?: string;
  args?: Record<string, unknown>;
  result?: unknown;
}

export interface AgentLoopResult {
  text: string;
  steps: AgentStep[];
  messages: unknown[];
}

interface OpenAiMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export async function runAgentLoop(opts: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    registry,
    userMessage,
    maxSteps = 6,
    systemPrompt = "你是一个会用工具的助手。需要数据时先调工具，不要凭空编造。",
  } = opts;

  const messages: OpenAiMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
  const steps: AgentStep[] = [];

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  for (let i = 0; i < maxSteps; i++) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages, tools: registry.openaiTools, stream: false }),
    });
    if (!res.ok) {
      throw new Error(`第 ${i + 1} 轮请求失败：HTTP ${res.status} ${await res.text()}`);
    }

    const body = (await res.json()) as {
      choices?: { message?: OpenAiMessage; finish_reason?: string }[];
    };
    const choice = body.choices?.[0];
    const msg = choice?.message;
    if (!msg) throw new Error("模型返回里没有 message");

    // 没有工具调用 = 这是最终答案
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      const text = msg.content ?? "";
      steps.push({ index: i, kind: "final" });
      messages.push({ role: "assistant", content: text });
      return { text, steps, messages };
    }

    // 有工具调用：整条 assistant 消息（含 tool_calls）必须先原样塞回去
    messages.push({
      role: "assistant",
      content: msg.content,
      tool_calls: msg.tool_calls,
    });

    for (const call of msg.tool_calls) {
      let args: Record<string, unknown> = {};
      let parseError: string | null = null;
      try {
        args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
      } catch {
        // 模型给了非法 JSON 是真实存在的情况，要转成可读错误回给它，而不是崩
        parseError = `参数不是合法 JSON：${call.function.arguments}`;
      }

      const result = parseError
        ? ({ ok: false, error: parseError } as const)
        : await registry.run(call.function.name, args);

      steps.push({
        index: i,
        kind: "tool_call",
        toolName: call.function.name,
        args,
        result: result.ok ? result.value : { error: result.error },
      });

      messages.push({
        role: "tool",
        // 这一行是整个循环里最容易漏的：id 对不上，下一轮一定 400
        tool_call_id: call.id,
        content: JSON.stringify(result.ok ? { ok: true, result: result.value } : { ok: false, error: result.error }),
      });
    }
  }

  throw new Error(`跑了 ${maxSteps} 轮还没收敛 —— 工具是不是一直失败、或者在互相踢皮球？`);
}
