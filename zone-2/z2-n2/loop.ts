/**
 * z2-n2 · 跑通一次完整的 tool calling 循环
 *
 * 三步：带 tools 问模型 → 模型回 tool_calls → 执行 + 把结果作为 role:"tool" 塞回去 → 再问。
 *
 * 验收点（`npm run check z2-n2`）：
 *   1. 一轮工具调用 + 一轮最终回答
 *   2. tool_call_id 必须原样回填（漏了真实 API 就 400）
 *   3. 工具抛错时循环不整体崩，错误回给模型
 *   4. maxSteps 上限拦住不收敛的模型
 *
 * 最容易漏的一行：`tool_call_id: call.id`。
 */
import type { ToolRegistry } from "../z2-n1/tools.ts";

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

export async function runAgentLoop(opts: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    registry,
    userMessage,
    maxSteps = 6,
    systemPrompt = "你是一个会用工具的助手。",
  } = opts;

  const messages: unknown[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
  const steps: AgentStep[] = [];

  // TODO 1: 写循环 for (let i = 0; i < maxSteps; i++)
  //   每轮 POST ${baseUrl}/chat/completions，body 带 { model, messages, tools: registry.openaiTools }
  //
  // TODO 2: 没有 tool_calls → 这是最终答案，push 一条 assistant 消息，return { text, steps, messages }
  //
  // TODO 3: 有 tool_calls →
  //   a) 把 assistant 消息**连 tool_calls 一起** push 回 messages
  //   b) 遍历每个 call：解析 arguments（坏 JSON 要转成错误而不是崩）、
  //      await registry.run(name, args)，把结果 push 成 { role:"tool", tool_call_id: call.id, content }
  //   c) 记一步到 steps
  //
  // TODO 4: 循环跑完还没 return → throw new Error("跑了 N 轮还没收敛")
  throw new Error("还没实现 runAgentLoop");
}
