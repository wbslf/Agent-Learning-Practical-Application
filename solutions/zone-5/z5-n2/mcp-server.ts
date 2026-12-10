/**
 * z5-n2 · 最小 MCP server：让别的 Agent 能把你当工具用（参考实现）
 *
 * MCP（Model Context Protocol）就是「用 JSON-RPC 2.0 说话的工具箱协议」。
 * 别的 Agent 连上你，先握手（initialize），再问有哪些工具（tools/list），
 * 然后调用（tools/call）。听起来简单，但有三条规则必须严格遵守，
 * 违反了在真实客户端上就是「连着但什么都不发生」——最难查的那种 bug：
 *
 *   1. **通知（notification）绝对不能回响应**。没有 id 的消息就是通知，
 *      你回一条响应，有的客户端会直接断开。
 *   2. **id 必须原样回显，包括类型**。客户端发 `"id": "abc"`，你回 `"id": 0`，
 *      响应就永远对不上号。
 *   3. **两类错误要分开**：协议层错误走 JSON-RPC 的 `error`（method 不存在 → -32601），
 *      工具执行失败走 `result.isError`。工具抛异常不是协议错误，
 *      你把它变成 JSON-RPC error，客户端会以为连接坏了。
 *
 * 状态：这个文件只做协议核心（可验收）。挂到 stdio 上只需要
 *   for await 逐行读、JSON.parse、handle()、有返回值就 write 回去。
 */

export interface McpTool {
  name: string;
  description: string;
  /** JSON Schema，形状和 OpenAI function calling 的 parameters 一样 */
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => unknown | Promise<unknown>;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "agent-dojo-mcp", version: "1.0.0" };

function errorResponse(id: string | number | null, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function textResult(text: string) {
  return { content: [{ type: "text", text }] };
}

/** 把工具返回值变成 MCP 要的文本块。字符串直接给，其它转 JSON。 */
function toText(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function createMcpServer(tools: McpTool[]) {
  const byName = new Map<string, McpTool>();
  for (const tool of tools) {
    if (byName.has(tool.name)) throw new Error(`工具名重复：${tool.name}`);
    byName.set(tool.name, tool);
  }

  async function handle(message: unknown): Promise<unknown | null> {
    if (message === null || typeof message !== "object" || Array.isArray(message)) {
      return errorResponse(null, -32600, "Invalid Request：不是 JSON-RPC 对象");
    }

    const req = message as JsonRpcRequest;
    // 用 hasOwnProperty 判，而不是 `req.id !== undefined`：
    // id 显式给 null 是合法的请求 id，不能和"没有 id"混为一谈。
    const isNotification = !Object.prototype.hasOwnProperty.call(req, "id");
    const id = req.id ?? null;

    // ---- 通知：处理，但一个字都不能回 ----
    if (isNotification) {
      // notifications/initialized、notifications/cancelled 之类
      // 这里不需要做副作用，但必须明确返回 null
      return null;
    }

    if (typeof req.method !== "string") {
      return errorResponse(id, -32600, "Invalid Request：缺 method");
    }

    switch (req.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
          },
        };

      case "tools/list":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            tools: tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema,
            })),
          },
        };

      case "tools/call": {
        const name = String(req.params?.name ?? "");
        const rawArgs = req.params?.arguments;
        const args =
          rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
            ? (rawArgs as Record<string, unknown>)
            : {};

        const tool = byName.get(name);
        if (!tool) {
          // 工具不存在：这是"调用失败"，不是"协议错误"。走 isError。
          return {
            jsonrpc: "2.0",
            id,
            result: {
              ...textResult(`未知工具：${name}。可用工具：${[...byName.keys()].join(", ") || "无"}`),
              isError: true,
            },
          };
        }

        try {
          const output = await tool.run(args);
          return { jsonrpc: "2.0", id, result: textResult(toText(output)) };
        } catch (err) {
          // 工具自己炸了：依然走 isError，把原因带回去让模型能自己纠正
          const reason = err instanceof Error ? err.message : String(err);
          return {
            jsonrpc: "2.0",
            id,
            result: {
              ...textResult(`工具 ${name} 执行失败：${reason}`),
              isError: true,
            },
          };
        }
      }

      default:
        return errorResponse(id, -32601, `Method not found: ${req.method}`);
    }
  }

  /**
   * 把 handle 挂到 stdio 上：每行一条 JSON-RPC 消息。
   * 这里没被验收覆盖（验收只验协议语义），但这是真实用法：
   *   node zone-5/z5-n2/mcp-server.ts
   */
  async function serveStdio(
    input: AsyncIterable<Buffer | string>,
    write: (line: string) => void,
  ): Promise<void> {
    let buffer = "";
    for await (const chunk of input) {
      buffer += chunk.toString();
      let newlineAt = buffer.indexOf("\n");
      while (newlineAt >= 0) {
        const line = buffer.slice(0, newlineAt).trim();
        buffer = buffer.slice(newlineAt + 1);
        newlineAt = buffer.indexOf("\n");
        if (!line) continue;

        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          write(JSON.stringify(errorResponse(null, -32700, "Parse error")));
          continue;
        }

        const response = await handle(parsed);
        // 通知的回包是 null —— 这里必须判空，否则会吐出 "null" 让客户端解析失败
        if (response !== null) write(JSON.stringify(response));
      }
    }
  }

  return { handle, serveStdio };
}
