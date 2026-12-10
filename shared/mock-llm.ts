/**
 * 本地假模型服务（Mock LLM）。
 *
 * 为什么需要它：学 Agent 最贵的一步是"调通一次真实的 tool calling"，
 * 但真实 API 要 key、要钱、要网络、还可能限流。把这条链路的**协议**抽出来做成
 * 本地 mock，你就能在不花钱、不联网的情况下反复练"请求长什么样、响应长什么样"。
 *
 * 这个 mock 刻意实现了 OpenAI 兼容的三个接口：
 *   POST /v1/chat/completions       —— 非流式 / 流式（stream: true）
 *   POST /v1/responses              —— 新版接口（openai SDK 3.x 的主路径）
 *   GET  /v1/models                 —— 列模型
 *
 * 而且它会**真的根据你传的工具**决定要不要返回 tool_calls，而不是返回一个死数据。
 * 这是关键：如果你的工具 schema 写错了，这里就会暴露出来。
 */
import type { IncomingMessage, ServerResponse } from "node:http";

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolDef {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

export interface ChatCompletionRequest {
  model?: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  tool_choice?: "auto" | "none" | { type: "function"; function: { name: string } };
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
}

const MODELS = ["mock-gpt-4o-mini", "mock-reasoner", "mock-cheap"];

/** 极简的分词：按空白和标点切，够 mock 用。 */
function tokens(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[。！？.!?\n])|\s+/)
    .filter((t) => t.length > 0);
}

function textOf(content: ChatMessage["content"]): string {
  return typeof content === "string" ? content : "";
}

/** 从"用户说了什么"里猜一个参数，让 mock 的 tool_calls 看起来是真的在用你的工具。 */
function guessArgs(toolName: string, prompt: string): Record<string, unknown> {
  const quoted = prompt.match(/["'“「]([^"'”」]{1,40})["'”」]/);
  const numeric = prompt.match(/-?\d+(?:\.\d+)?/);
  const lower = prompt.toLowerCase();

  if (/weather|天气/i.test(toolName)) {
    const city = quoted?.[1] ?? (/(北京|上海|杭州|深圳|广州|成都)/.exec(prompt)?.[1] ?? "杭州");
    return { city, unit: /fahrenheit|华氏/i.test(prompt) ? "fahrenheit" : "celsius" };
  }
  if (/search|搜索|检索/i.test(toolName)) {
    return { query: quoted?.[1] ?? prompt.slice(0, 40).trim(), limit: 3 };
  }
  if (/calc|计算|add|sum/i.test(toolName)) {
    return { a: numeric ? Number(numeric[0]) : 2, b: 3 };
  }
  if (/sql|query|db|database/i.test(toolName)) {
    return { sql: "SELECT count(*) AS n FROM users WHERE active = 1" };
  }
  // 兜底：把 prompt 里第一个引号串塞进第一个看起来像文本的参数。
  if (quoted) return { input: quoted[1] };
  if (lower.includes("json")) return { input: "structured" };
  return {};
}

/**
 * 决定这一轮返回什么。
 * 规则（刻意简单，但覆盖了 Agent 循环的三种关键状态）：
 *  - 有 tools 且这是第一轮（没有 tool 结果）→ 返回 tool_calls
 *  - 有 tool 结果 → 返回最终文本（把工具结果念一遍）
 *  - 没有 tools → 返回文本
 */
export function decideReply(req: ChatCompletionRequest): {
  kind: "tool_calls" | "text";
  text: string;
  toolCalls: ToolCall[];
} {
  const messages = req.messages ?? [];
  const toolResults = messages.filter((m) => m.role === "tool");
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = lastUser ? textOf(lastUser.content) : "";
  const tools = req.tools ?? [];

  const forced =
    req.tool_choice && typeof req.tool_choice === "object" ? req.tool_choice.function.name : null;

  if (tools.length > 0 && req.tool_choice !== "none" && toolResults.length === 0) {
    const target = forced
      ? tools.find((t) => t.function.name === forced)
      : tools[Math.floor(prompt.length % tools.length)];
    if (target) {
      const args = guessArgs(target.function.name, prompt);
      return {
        kind: "tool_calls",
        text: "",
        toolCalls: [
          {
            id: `call_mock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            type: "function",
            function: { name: target.function.name, arguments: JSON.stringify(args) },
          },
        ],
      };
    }
  }

  if (toolResults.length > 0) {
    const last = toolResults[toolResults.length - 1];
    const content = last ? textOf(last.content) : "";
    return { kind: "text", text: `工具返回：${content.slice(0, 200)}。基于这个结果，我的回答是……`, toolCalls: [] };
  }

  const echo = prompt ? prompt.slice(0, 60) : "（空输入）";
  return {
    kind: "text",
    text: `[mock] 我收到了你的请求：「${echo}」。这是一条本地模拟回复，没有调用任何真实模型。`,
    toolCalls: [],
  };
}

function nowId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function chatCompletionPayload(req: ChatCompletionRequest) {
  const reply = decideReply(req);
  const message =
    reply.kind === "tool_calls"
      ? { role: "assistant", content: null, tool_calls: reply.toolCalls }
      : { role: "assistant", content: reply.text };

  return {
    id: nowId("chatcmpl"),
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: req.model ?? MODELS[0],
    choices: [
      {
        index: 0,
        message,
        finish_reason: reply.kind === "tool_calls" ? "tool_calls" : "stop",
      },
    ],
    usage: {
      prompt_tokens: JSON.stringify(req.messages ?? []).length >> 2,
      completion_tokens: reply.text.length >> 2,
      total_tokens: 0,
    },
  };
}

/** 把一段文本切成"看起来像 token"的块，用于流式。 */
export function chunkText(text: string, size = 4): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/**
 * 流式输出。必须遵守的顺序：
 *   role 首块 → 内容增量块 → finish_reason 块 → [DONE]
 * 顺序错了 openai SDK 会解析失败，这就是你要练的"协议契约"。
 */
export async function streamChatCompletion(
  req: ChatCompletionRequest,
  res: ServerResponse,
  opts: { chunkDelayMs?: number; chunkSize?: number } = {},
): Promise<void> {
  const { openSse } = await import("./http.ts");
  const sse = openSse(res);
  const reply = decideReply(req);
  const id = nowId("chatcmpl");
  const model = req.model ?? MODELS[0];
  const created = Math.floor(Date.now() / 1000);
  const delay = opts.chunkDelayMs ?? 15;

  const base = { id, object: "chat.completion.chunk", created, model };
  const send = async (delta: unknown, finish: string | null = null) => {
    sse.data({ ...base, choices: [{ index: 0, delta, finish_reason: finish }] });
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
  };

  await send({ role: "assistant" });

  if (reply.kind === "tool_calls") {
    const tc = reply.toolCalls[0]!;
    // 工具调用也是分块发的：先给 id 和 name，再逐段给 arguments 字符串。
    await send({
      tool_calls: [
        { index: 0, id: tc.id, type: "function", function: { name: tc.function.name, arguments: "" } },
      ],
    });
    for (const piece of chunkText(tc.function.arguments, 8)) {
      await send({ tool_calls: [{ index: 0, function: { arguments: piece } }] });
    }
    await send({}, "tool_calls");
  } else {
    for (const piece of chunkText(reply.text, opts.chunkSize ?? 6)) {
      await send({ content: piece });
      if (res.destroyed) break;
    }
    await send({}, "stop");
  }

  sse.end();
}

/** /v1/responses 的返回体。字段名和 chat.completions 完全不同，这是新版 SDK 的路径。 */
export function responsesPayload(req: ChatCompletionRequest) {
  const reply = decideReply(req);
  const output =
    reply.kind === "tool_calls"
      ? [
          {
            type: "function_call",
            id: nowId("fc"),
            call_id: reply.toolCalls[0]!.id,
            name: reply.toolCalls[0]!.function.name,
            arguments: reply.toolCalls[0]!.function.arguments,
            status: "completed",
          },
        ]
      : [
          {
            type: "message",
            id: nowId("msg"),
            role: "assistant",
            status: "completed",
            content: [{ type: "output_text", text: reply.text, annotations: [] }],
          },
        ];

  return {
    id: nowId("resp"),
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "completed",
    model: req.model ?? MODELS[0],
    output,
    output_text: reply.kind === "text" ? reply.text : "",
    usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
  };
}

/**
 * mock 服务的独立启动函数。每个考点会用它起一个随机端口的服务，
 * 这样多个考点并行跑也不会撞端口。
 */
export async function startMockLlm(port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  const { createServer } = await import("node:http");
  const { readJsonBody, sendJson, sendError } = await import("./http.ts");

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    try {
      if (req.method === "GET" && url.pathname === "/v1/models") {
        sendJson(res, 200, {
          object: "list",
          data: MODELS.map((id) => ({ id, object: "model", owned_by: "mock" })),
        });
        return;
      }

      if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
        const body = await readJsonBody<ChatCompletionRequest>(req);
        if (!Array.isArray(body.messages)) {
          sendError(res, 400, "messages 必须是数组");
          return;
        }
        if (body.stream) {
          await streamChatCompletion(body, res, { chunkDelayMs: Number(url.searchParams.get("delay") ?? 10) });
        } else {
          sendJson(res, 200, chatCompletionPayload(body));
        }
        return;
      }

      if (req.method === "POST" && url.pathname === "/v1/responses") {
        const body = await readJsonBody<ChatCompletionRequest>(req);
        sendJson(res, 200, responsesPayload(body));
        return;
      }

      if (req.method === "POST" && url.pathname === "/v1/fail") {
        // 专门用来练错误处理：返回 429 并带 Retry-After。
        sendJson(res, 429, { error: { message: "rate limited by mock", type: "rate_limit_error" } }, {
          "retry-after": "1",
        });
        return;
      }

      sendError(res, 404, `没有这个路由：${url.pathname}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = err instanceof SyntaxError ? 400 : 500;
      sendError(res, status, message);
    }
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("mock server 没能拿到端口");
  const url = `http://127.0.0.1:${addr.port}`;

  return {
    url,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

/** 给考点用的工具：起服务、跑回调、一定关掉。baseUrl 已带 /v1，和真实 API 一致。 */
export async function withMockLlm<T>(fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const mock = await startMockLlm(0);
  try {
    return await fn(`${mock.url}/v1`);
  } finally {
    await mock.close();
  }
}
