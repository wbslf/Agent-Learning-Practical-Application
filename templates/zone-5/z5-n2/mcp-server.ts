/**
 * z5-n2 · 最小 MCP server：让别的 Agent 能把你当工具用
 *
 * MCP（Model Context Protocol）就是「用 JSON-RPC 2.0 说话的工具箱」。
 * 别的 Agent 连上你，先握手（initialize），再问有哪些工具（tools/list），
 * 然后调用（tools/call）。
 *
 * 验收点（`npm run check z5-n2`）：
 *   1. initialize 返回协议版本、tools 能力与 serverInfo，且 id 原样回显
 *   2. 通知（没有 id）必须返回 null，不能回响应
 *   3. tools/list 每个工具带 name / description / inputSchema
 *   4. tools/call 成功时返回文本 content
 *   5. 未知工具返回 isError，而不是抛异常也不是协议错误
 *   6. 工具内部抛异常时返回 isError，并把原因带回去
 *   7. 未知 method 走 JSON-RPC error，code 是 -32601
 *
 * 三条最容易违反的规则（违反了在真实客户端上表现是「连着但什么都不发生」）：
 *   - 没有 id 的消息是**通知**，处理完必须返回 null。回一条响应，
 *     严格按规范实现的客户端会直接断开 —— 而日志里只有「连接已关闭」。
 *   - id 要原样回显，**连同类型**。客户端发 "abc"，你回 0，响应永远配不上号。
 *   - 两类错误别混：method 不存在是**协议**错误（JSON-RPC error, -32601）；
 *     工具执行失败是 **result.isError**。把后者写成前者，客户端会以为连接坏了。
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
