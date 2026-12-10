/**
 * z2-n1 · 把函数变成模型能调用的工具（schema 是契约）
 *
 * 模型不会"调用你的函数"，它只会输出一段 JSON 说"我想调这个工具、参数是这些"。
 * 你的活是：把函数签名翻译成一个 JSON Schema，再把模型吐的参数解析回来。
 *
 * 交付物：defineTool() —— 声明式定义；toOpenAITool() —— 转成协议格式；
 *         runTool() —— 按名字找到工具、解析参数、执行、把结果序列化成字符串。
 *
 * 验收重点（`npm run check z2-n1`）：
 *   - schema 必须真的是 JSON Schema 形状（type/object/properties/required）
 *   - 必填参数缺失时，run() 要返回结构化错误，而不是抛异常
 *   - 参数是字符串 "3" 时要能转成数字 3（模型经常这么干）
 *   - 未知工具名要报错，不能被静默忽略
 */

export interface ToolParamDef {
  type: "string" | "number" | "boolean" | "object" | "array";
  description: string;
  required?: boolean;
  /** number 类型的取值范围，会在校验时用上 */
  min?: number;
  max?: number;
}

export interface ToolDefinition<I = Record<string, unknown>, O = unknown> {
  name: string;
  description: string;
  params: Record<string, ToolParamDef>;
  run: (input: I) => O | Promise<O>;
}

/** 声明一个工具。这里基本是恒等函数，作用是给你类型推导和统一入口。 */
export function defineTool<I = Record<string, unknown>, O = unknown>(
  def: ToolDefinition<I, O>,
): ToolDefinition<I, O> {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(def.name)) {
    throw new Error(`工具名不合法：${def.name}（首字符必须是字母或下划线，最长 64 位）`);
  }
  return def;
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

/**
 * 转成 OpenAI 的 tools 格式。
 * 注意 `required` 是**工具级**的数组，不是每个参数自己带的布尔值 —— 这是最常见的写错点。
 */
export function toOpenAITool(def: ToolDefinition): OpenAITool {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const [key, p] of Object.entries(def.params)) {
    const schema: Record<string, unknown> = { type: p.type, description: p.description };
    if (p.type === "number") {
      if (typeof p.min === "number") schema.minimum = p.min;
      if (typeof p.max === "number") schema.maximum = p.max;
    }
    if (p.type === "array") schema.items = { type: "string" };
    properties[key] = schema;
    if (p.required) required.push(key);
  }

  return {
    type: "function",
    function: {
      name: def.name,
      description: def.description,
      parameters: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    },
  };
}

export type ToolResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; error: string; field?: string };

const NUMERIC = new Set(["number"]);

/**
 * 按类型把模型给的参数"洗"成你函数想要的形状。
 * 核心是 number：模型有相当高的概率给你 "3" 而不是 3。
 */
export function coerceArgs(
  params: Record<string, ToolParamDef>,
  raw: Record<string, unknown>,
): ToolResult<Record<string, unknown>> {
  const out: Record<string, unknown> = {};

  for (const [key, p] of Object.entries(params)) {
    const v = raw[key];

    if (v === undefined || v === null || v === "") {
      if (p.required) {
        return { ok: false, error: `缺少必填参数 ${key}`, field: key };
      }
      continue;
    }

    if (NUMERIC.has(p.type)) {
      const n = typeof v === "number" ? v : Number(String(v).trim());
      if (!Number.isFinite(n)) {
        return { ok: false, error: `参数 ${key} 应该是数字，收到 ${JSON.stringify(v)}`, field: key };
      }
      if (typeof p.min === "number" && n < p.min) {
        return { ok: false, error: `参数 ${key} 不能小于 ${p.min}（收到 ${n}）`, field: key };
      }
      if (typeof p.max === "number" && n > p.max) {
        return { ok: false, error: `参数 ${key} 不能大于 ${p.max}（收到 ${n}）`, field: key };
      }
      out[key] = n;
      continue;
    }

    if (p.type === "boolean") {
      if (typeof v === "boolean") out[key] = v;
      else if (v === "true" || v === "1") out[key] = true;
      else if (v === "false" || v === "0") out[key] = false;
      else return { ok: false, error: `参数 ${key} 应该是布尔值`, field: key };
      continue;
    }

    if (p.type === "string") {
      out[key] = typeof v === "string" ? v : String(v);
      continue;
    }

    if (p.type === "object" || p.type === "array") {
      if (typeof v !== "object") {
        return { ok: false, error: `参数 ${key} 应该是 ${p.type}`, field: key };
      }
      out[key] = v;
      continue;
    }
  }

  // 把 schema 里没声明的字段丢掉，而不是原样透传给函数 —— 免得模型塞进来奇怪的东西
  return { ok: true, value: out };
}

export interface ToolRegistry {
  tools: ToolDefinition[];
  byName: Map<string, ToolDefinition>;
  openaiTools: OpenAITool[];
  run: (name: string, rawArgs: Record<string, unknown>) => Promise<ToolResult>;
}

export function createRegistry(tools: ToolDefinition[]): ToolRegistry {
  const byName = new Map<string, ToolDefinition>();
  for (const t of tools) {
    if (byName.has(t.name)) throw new Error(`工具名重复：${t.name}`);
    byName.set(t.name, t);
  }

  const run = async (name: string, rawArgs: Record<string, unknown>): Promise<ToolResult> => {
    const tool = byName.get(name);
    if (!tool) {
      return { ok: false, error: `没有这个工具：${name}。可用：${[...byName.keys()].join(", ")}` };
    }
    const coerced = coerceArgs(tool.params, rawArgs ?? {});
    if (!coerced.ok) return coerced;
    try {
      const value = await tool.run(coerced.value as never);
      return { ok: true, value };
    } catch (err) {
      // 工具内部抛错不应该让整个 Agent 循环崩掉，转成可读错误让模型自己决定怎么办
      return { ok: false, error: `工具执行失败：${err instanceof Error ? err.message : String(err)}` };
    }
  };

  return {
    tools,
    byName,
    openaiTools: tools.map(toOpenAITool),
    run,
  };
}

/** 把工具结果序列化成放进 tool message 的字符串。 */
export function serializeResult(result: ToolResult): string {
  return JSON.stringify(result.ok ? { ok: true, result: result.value } : { ok: false, error: result.error });
}
