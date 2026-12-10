/**
 * z5-n2 · 最小 MCP server：让别的 Agent 能把你当工具用
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * z2-n1 你把自己的函数变成了「模型能调用的工具」。
 * 但那套工具只能在你自己的进程里用 —— 换个产品、换个模型就没了。
 *
 * MCP（Model Context Protocol）解决的就是这个：它把「工具有哪些、怎么调」
 * 定成一个标准协议，任何支持 MCP 的客户端（Claude Desktop、各种 IDE 插件）
 * 都能直接接上你的服务，不用为每个客户端写一遍适配。
 *
 * 技术上它极其朴素：**JSON-RPC 2.0**，就是「传 JSON 消息」的约定。
 * 握手 → 列工具 → 调工具，三步。
 *
 * 这一关的难点全部在**协议细节**上。而且这个地方有个特点：
 * 写错了不会报错，只会表现为「客户端连着，但什么都不发生」。
 * 没有日志、没有异常，你只能猜。所以下面那三条规则要背下来。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   MCP                Model Context Protocol。让 Agent 互相发现工具的标准协议。
 *
 *   JSON-RPC 2.0       一种消息格式约定：每条消息有 jsonrpc:"2.0"、method、params、id。
 *                     响应里必须有 id（和请求对上）以及 result 或 error 二选一。
 *
 *   initialize         握手。客户端第一句永远是它："你支持什么版本、有什么能力"。
 *                     必须先答这个，客户端才敢往下走。
 *
 *   ⚠️ 通知 / notification
 *                     一条**没有 id** 的消息。意思是「我不需要你回答」。
 *                     处理完必须返回 null（什么都不回）。回了响应，严格实现的客户端会直接断开。
 *                     判断方式是 hasOwnProperty("id")，不能用 `if (req.id)` ——
 *                     因为 id 可以是 0，而 0 是假值，会被误判成通知。
 *
 *   ⚠️ id 原样回显      客户端发 "abc"，你就得回 "abc"。回 0 或回 "1" 都配上号。
 *                     注意是**连同类型**：发字符串就回字符串，发数字就回数字。
 *
 *   ⚠️ 两类错误别混
 *                     · method 不存在 → 这是**协议**错误，走 JSON-RPC 的 error 字段，
 *                       code 是 -32601（"Method not found"，这个数字是规范写死的）
 *                     · 工具执行失败 → 这是**业务**结果，走 result.isError: true
 *                     把后者写成前者，客户端会以为连接坏了，直接把你踢掉。
 *
 *   -32601             JSON-RPC 规范里"方法不存在"的错误码。别自己编数字。
 *
 *   isError            result 里的一个布尔字段，表示"工具跑了但失败了"。
 *                     这种失败应该让**模型看到**（它会自己想办法），而不是中断协议。
 *
 *   tools/list         列出所有工具。
 *   tools/call         调用一个工具。
 *   inputSchema        每个工具的参数说明（就是 z2-n1 的 JSON Schema）。
 *
 *   serverInfo         告诉客户端"我是谁、什么版本"。排查问题时非常有用。
 *
 *   stdio              用标准输入输出通信。MCP 支持的传输方式之一，
 *                     好处是完全不需要网络端口，本地进程之间直接管道对话。
 *                     （另一个常见方式叫 SSE，你已经会了）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z5-n2`）
 *   1. initialize 返回协议版本、tools 能力与 serverInfo，且 id 原样回显
 *   2. 通知（没有 id）必须返回 null，不能回响应
 *   3. tools/list 每个工具带 name / description / inputSchema
 *   4. tools/call 成功时返回文本 content
 *   5. 未知工具返回 isError，而不是抛异常也不是协议错误
 *   6. 工具内部抛异常时返回 isError，并把原因带回去
 *   7. 未知 method 走 JSON-RPC error，code 是 -32601
 *
 * 【三条最容易违反的规则】（违反了在真实客户端上表现是「连着但什么都不发生」）
 *   - 没有 id 的消息是**通知**，处理完必须返回 null。回一条响应，
 *     严格按规范实现的客户端会直接断开 —— 而日志里只有「连接已关闭」。
 *   - id 要原样回显，**连同类型**。客户端发 "abc"，你回 0，响应永远配不上号。
 *   - 两类错误别混：method 不存在是**协议**错误（JSON-RPC error, -32601）；
 *     工具执行失败是 **result.isError**。把后者写成前者，客户端会以为连接坏了。
 *
 * 【做完这一关你应该能回答】
 *   · 为什么 `if (req.id)` 判断通知是错的？（id 可以是 0）
 *   · 为什么"工具执行失败"不该中断协议？（模型能看到错误并换策略，中断就什么机会都没了）
 * ══════════════════════════════════════════════════════════════════
 */

export interface McpTool {
  name: string;
  description: string;
  /** JSON Schema，形状和 OpenAI function calling 的 parameters 一样 */
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => unknown | Promise<unknown>;
}

/**
 * 创建一个 MCP server。返回 { handle }，handle 收一条已解析的 JSON-RPC 消息，
 * 返回要回写的对象；通知返回 null。
 */
export function createMcpServer(tools: McpTool[]) {
  // TODO 1: 建 name → tool 的 Map，顺手挡住重名
  //
  // TODO 2: 写 handle(message)：
  //   a) message 不是对象 → errorResponse(null, -32600, "Invalid Request")
  //   b) 判断有没有 id：用 Object.prototype.hasOwnProperty.call(req, "id")，
  //      **不要**用 `req.id !== undefined` —— 显式传 null 也是合法 id
  //   c) 没有 id → 通知，直接 return null（一个字节都不能回）
  //   d) switch(method)：initialize / tools/list / tools/call / default
  //      - initialize: result 里放 protocolVersion、capabilities.tools、serverInfo
  //      - tools/list: result.tools = [{name, description, inputSchema}]
  //      - tools/call: 从 params 取 name 和 arguments；工具不存在或抛异常都要
  //        回 { content: [{type:"text", text}], isError: true }，不能真的抛出去
  //      - default: errorResponse(id, -32601, "Method not found: " + method)
  //
  // TODO 3: 返回 { handle }
  throw new Error("还没实现 createMcpServer");
}
