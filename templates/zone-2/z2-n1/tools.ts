/**
 * z2-n1 · 把函数变成模型能调用的工具（schema 是契约）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 先说一件最容易误解的事：
 *
 *   **模型不会真的调用你的函数。它根本没有能力执行代码。**
 *
 * 它做的事只有一件：吐一段 JSON，说「我想调 run_sql，参数是 {"sql":"select 1"}」。
 * 真正去查数据库的，是你自己的代码。所谓"工具调用"（tool calling）是这样一个来回：
 *
 *   你：这是一份工具清单（JSON Schema），你有这些工具可用
 *   模型：那我调一下 run_sql，参数是这些      ← 只输出文字，什么都没执行
 *   你：（自己执行）结果是这 5 行
 *   模型：好，根据这个结果，答案是……
 *
 * 所以这一关的核心就一句话：**你要把「函数」翻译成「模型看得懂的说明书」。**
 * 那份说明书就是 JSON Schema。
 *
 * 为什么这件事这么重要：说明书写错了，模型就会一直传错参数。
 * 而模型不会告诉你"你的 schema 有 bug"，它只会照着错的假设调用，然后失败。
 * 你看到的现场是「AI 老是调错工具」——根因在说明书。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   JSON Schema       一份描述「数据长什么样」的 JSON。
 *                     比如 { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] }
 *                     意思是「一个对象，有个字段叫 sql，是字符串，必须给」。
 *                     （GLOSSARY 第 6 类 · JSON Schema）
 *
 *   properties        对象里有哪些字段，每个字段是什么类型。
 *
 *   required  ⚠️      本关第一大坑：OpenAI 的 required 是**工具级的一个数组**
 *                     （放在 parameters 里，形如 required: ["sql"]），
 *                     不是每个参数各带一个 required: true。
 *                     写成后者，模型那边会当成「没有必填项」，然后什么都不传给你。
 *
 *   additionalProperties
 *                     是否允许 schema 里没声明的字段。一般设 false，
 *                     这样模型瞎编的字段会被服务端拒掉，你能早点发现 schema 有问题。
 *
 *   coerce / 强制转换  把 "3" 变成 3。为什么需要：模型返回的参数经常是字符串
 *                     （尤其从 JSON 里复制数字时），但你的函数要的是数字。
 *                     不转的话，字符串 "3" 会在后续计算里变成 "310" 这种骚操作。
 *
 *   ToolResult        一个「盒子」：{ ok: true, value } 或 { ok: false, error }。
 *                     为什么不用 throw：因为工具执行失败是**正常情况**，
 *                     你要把它作为结果回给模型看，而不是让整个流程崩掉。
 *                     （对比 z0-n5 的 safeToNumber）
 *
 *   registry / 注册表   一张 name → 工具 的对照表。模型说"我要调 run_sql"，
 *                     你拿这个名字去表里查，查到了才执行。
 *                     为什么要查表而不是 if/else：工具随时会加，表能动态长。
 *
 *   defineTool        一个"原样返回但顺手做校验"的函数。这类函数叫「身份函数」，
 *                     看起来什么都没干，价值在于「在定义的那一刻就把错误暴露出来」。
 *                     工具名写错了、重名了，在这里就崩，而不是等线上调用时才发现。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z2-n1`）
 *   1. toOpenAITool 生成合法 JSON Schema（type/object/properties/required）
 *   2. 字符串 "3" 要能转成数字 3
 *   3. 缺必填参数 → 返回 { ok:false, error }，不抛异常
 *   4. 未知工具名 → 报错并列出可用工具
 *   5. min/max 范围校验生效
 *
 * 【做完这一关你应该能回答】
 *   · 模型说「我要调 run_sql」之后，谁真的执行了 SQL？（你）
 *   · 为什么工具失败要返回 { ok:false } 而不是 throw？（抛出去就没人告诉模型"失败了"，它会以为成功了）
 *   · 工具名为什么限制成 ^[a-zA-Z_][a-zA-Z0-9_]{0,63}$？（各家 API 的约定，中文名或空格会被拒）
 * ══════════════════════════════════════════════════════════════════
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
