/**
 * z2-boss · BOSS 战：一个能查库并返回结构化结果的 Agent 端点
 *
 * 这是 JD 里最典型的一道题。要求串起全部：
 *   工具 schema（含校验）→ Agent 循环 → 真实读 sqlite → 结构化输出 → 流式可观测
 *
 * 场景：给一个只读 SQLite 数据库，用户用自然语言问"有多少活跃用户"，
 * Agent 要自己决定执行哪条 SQL，拿到结果后用 JSON 回答。
 *
 * 契约（`npm run check z2-boss`）：
 *   POST /api/ask  body: { question: string }
 *   → 200 { answer: string, sql: string | null, rows: unknown[], rowCount: number }
 *   → 400 question 缺失
 *
 * 安全边界（这是本关的重点，不是加分项）：
 *   - 只允许单条 SELECT，禁止任何写操作
 *   - 要拦分号拼接的多语句
 *   - 要限制返回行数（不然一条 SELECT * 能把内存打满）
 */
import { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRegistry, defineTool, type ToolRegistry } from "../z2-n1/tools.ts";
import type { AgentLoopResult } from "../z2-n2/loop.ts";

export const MAX_ROWS = 200;

/** 危险语句白名单式拦截：只有以 select/with 开头、且不含写操作关键字的才放行。 */
export function validateSql(sql: string): { ok: true; sql: string } | { ok: false; reason: string } {
  const trimmed = sql.trim().replace(/;+\s*$/, "");
  if (!trimmed) return { ok: false, reason: "SQL 为空" };

  const lower = trimmed.toLowerCase();

  if (!/^(select|with)\b/.test(lower)) {
    return { ok: false, reason: "只允许 SELECT（可以用 WITH ... SELECT）" };
  }

  const forbidden = [
    /\binsert\b/,
    /\bupdate\b/,
    /\bdelete\b/,
    /\bdrop\b/,
    /\balter\b/,
    /\bcreate\b/,
    /\breplace\b/,
    /\battach\b/,
    /\bpragma\b/,
    /\bvacuum\b/,
  ];
  for (const re of forbidden) {
    if (re.test(lower)) return { ok: false, reason: `SQL 里出现了被禁止的关键字：${re.source}` };
  }

  // 分号拼接：中间位置出现分号即视为多语句
  if (trimmed.includes(";")) {
    return { ok: false, reason: "不允许多条语句（检测到分号）" };
  }

  // 注释符常被用来藏东西，一并拒绝
  if (/--|\/\*/.test(trimmed)) {
    return { ok: false, reason: "SQL 里不允许出现注释" };
  }

  return { ok: true, sql: trimmed };
}

export interface QueryOutcome {
  sql: string;
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}

/** 建一个内存库，塞一点种子数据。验收也会用它。 */
export function createSeedDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      city TEXT
    );
  `);
  const insert = db.prepare("INSERT INTO users (name, active, city) VALUES (?, ?, ?)");
  const seed: [string, number, string][] = [
    ["阿罗", 1, "杭州"],
    ["小林", 1, "上海"],
    ["老陈", 0, "杭州"],
    ["Mia", 1, "北京"],
    ["阿星", 0, "深圳"],
  ];
  for (const [n, a, c] of seed) insert.run(n, a, c);
  return db;
}

export function runQuery(db: DatabaseSync, rawSql: string): QueryOutcome {
  const check = validateSql(rawSql);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const stmt = db.prepare(check.sql);
  const all = stmt.all() as Record<string, unknown>[];
  const truncated = all.length > MAX_ROWS;
  const rows = truncated ? all.slice(0, MAX_ROWS) : all;
  return { sql: check.sql, rows, rowCount: rows.length, truncated };
}

/** 把 DB 包成一个工具，让 Agent 自己决定查什么。 */
export function buildRegistry(db: DatabaseSync): ToolRegistry {
  const queryTool = defineTool<{ sql: string }, QueryOutcome>({
    name: "run_sql",
    description:
      "在只读 SQLite 库上执行一条 SELECT。表 users(id, name, active, city)。只允许单条 SELECT。",
    params: {
      sql: { type: "string", description: "一条 SQLite SELECT 语句", required: true },
    },
    run: (input) => runQuery(db, input.sql),
  });

  return createRegistry([queryTool]);
}

export interface AskResult {
  answer: string;
  sql: string | null;
  rows: unknown[];
  rowCount: number;
}

/** 从一次 Agent 循环里把"用了哪条 SQL、拿到什么结果"提取出来。 */
export function extractAskResult(loop: AgentLoopResult): AskResult {
  const sqlStep = [...loop.steps].reverse().find((s) => s.kind === "tool_call" && s.toolName === "run_sql");
  const toolResult = sqlStep?.result as QueryOutcome | { error?: string } | undefined;

  const sql = (() => {
    const args = sqlStep?.args as { sql?: unknown } | undefined;
    return typeof args?.sql === "string" ? args.sql : null;
  })();

  if (!toolResult || typeof toolResult !== "object" || !("rows" in toolResult)) {
    const err = (toolResult as { error?: string } | undefined)?.error ?? "没有执行任何 SQL";
    return { answer: `查询失败：${err}`, sql, rows: [], rowCount: 0 };
  }

  const rows = toolResult.rows;
  return {
    answer: loop.text,
    sql,
    rows,
    rowCount: toolResult.rowCount,
  };
}

export function createAskHandler(opts: { db: DatabaseSync; baseUrl: string; model?: string }) {
  const registry = buildRegistry(opts.db);

  return (req: IncomingMessage, res: ServerResponse): void => {
    void (async () => {
      if (req.method !== "POST") {
        return json(res, 405, { error: { message: "只支持 POST" } });
      }

      let body: { question?: unknown };
      try {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as typeof body;
      } catch {
        return json(res, 400, { error: { message: "请求体不是合法 JSON" } });
      }

      if (typeof body.question !== "string" || body.question.trim().length === 0) {
        return json(res, 400, { error: { message: "缺少 question（非空字符串）" } });
      }

      const { runAgentLoop } = await import("../z2-n2/loop.ts");
      try {
        const loop = await runAgentLoop({
          baseUrl: opts.baseUrl,
          model: opts.model,
          registry,
          userMessage: body.question,
          systemPrompt:
            "你是数据助手。用户问数据时，用 run_sql 查库再回答。只写单条 SELECT。回答用一句中文说清结论。",
          maxSteps: 4,
        });
        json(res, 200, extractAskResult(loop));
      } catch (err) {
        json(res, 502, {
          error: { message: `Agent 循环失败：${err instanceof Error ? err.message : String(err)}` },
        });
      }
    })();
  };
}

function json(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}
