/**
 * z2-n1 · 把函数变成模型能调用的工具（schema 是契约）
 *
 * 模型不会真的调用你的函数，它只会吐一段 JSON 说「我想调 run_sql，参数是这些」。
 * 你负责把函数翻译成 JSON Schema，再把参数解析、校验、执行回来。
 *
 * 验收点（`npm run check z2-n1`）：
 *   1. toOpenAITool 生成合法 JSON Schema（type/object/properties/required）
 *   2. 字符串 "3" 要能转成数字 3
 *   3. 缺必填参数 → 返回 { ok:false, error }，不抛异常
 *   4. 未知工具名 → 报错并列出可用工具
 *   5. min/max 范围校验生效
 *
 * 第一个坑：OpenAI 的 required 是**工具级**数组，不是每个参数各带一个 required: true。
 */

export interface ToolParamDef {
  type: "string" | "number" | "boolean" | "object" | "array";
  description: string;
  required?: boolean;
  min?: number;
  max?: number;
}

export interface ToolDefinition<I = Record<string, unknown>, O = unknown> {
  name: string;
  description: string;
  params: Record<string, ToolParamDef>;
  run: (input: I) => O | Promise<O>;
}

export function defineTool<I = Record<string, unknown>, O = unknown>(
  def: ToolDefinition<I, O>,
): ToolDefinition<I, O> {
  // TODO 1: 校验工具名（^[a-zA-Z_][a-zA-Z0-9_]{0,63}$），不合法就抛错。然后原样返回。
  throw new Error("还没实现 defineTool");
}

export interface OpenAITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required: string[];
      additionalProperties: boolean;
    };
  };
}

export function toOpenAITool(def: ToolDefinition): OpenAITool {
  // TODO 2: 遍历 def.params，把每个参数翻成 { type, description }，
  //         number 类型额外带上 minimum/maximum，array 带上 items:{type:"string"}。
  //         同时把 required 的参数名收集到**工具级**的 required 数组里。
  throw new Error("还没实现 toOpenAITool");
}

export type ToolResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; error: string; field?: string };

export function coerceArgs(
  params: Record<string, ToolParamDef>,
  raw: Record<string, unknown>,
): ToolResult<Record<string, unknown>> {
  // TODO 3: 按 param.type 洗参数：
  //   - number: Number(v) 转换，非有限数报错，并检查 min/max
  //   - boolean: "true"/"1" → true
  //   - string: 非字符串就 String(v)
  //   - required 但缺失/空 → { ok:false, error: `缺少必填参数 ${key}`, field: key }
  //   - 只返回 schema 里声明过的字段（丢掉多余的）
  throw new Error("还没实现 coerceArgs");
}

export interface ToolRegistry {
  tools: ToolDefinition[];
  byName: Map<string, ToolDefinition>;
  openaiTools: OpenAITool[];
  run: (name: string, rawArgs: Record<string, unknown>) => Promise<ToolResult>;
}

export function createRegistry(tools: ToolDefinition[]): ToolRegistry {
  // TODO 4: 建 name→tool 的表（重名抛错），
  //         run() 里：找不到工具 → { ok:false, error: 列可用工具名 }；
  //         参数校验失败 → 直接返回；run 抛错 → catch 成 { ok:false, error }
  throw new Error("还没实现 createRegistry");
}

export function serializeResult(result: ToolResult): string {
  return JSON.stringify(result.ok ? { ok: true, result: result.value } : { ok: false, error: result.error });
}
