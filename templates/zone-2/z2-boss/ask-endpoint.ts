/**
 * z2-boss · BOSS：能查库并返回结构化结果的 Agent 端点
 *
 * JD 里最典型的一道题。但重点不是跑通流程，而是 SQL 安全边界。
 *
 * 验收点（`npm run check z2-boss`）：
 *   1. validateSql 拦住写操作、多语句、注释拼接
 *   2. 种子库 5 个用户能查到
 *   3. 行数上限真的截断
 *   4. POST /api/ask 端到端结构化返回
 *   5. 缺 question → 400
 *
 * 记住：`SELECT 1; DROP TABLE users` 也是以 select 开头的。
 */
import { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRegistry, defineTool } from "../z2-n1/tools.ts";
import { runAgentLoop } from "../z2-n2/loop.ts";

export const MAX_ROWS = 200;

export function validateSql(_sql: string): { ok: true; sql: string } | { ok: false; reason: string } {
  // TODO 1: 白名单式校验：
  //   - 去尾部分号后，必须以 select 或 with 开头
  //   - 不含 insert/update/delete/drop/alter/create/replace/attach/pragma/vacuum
  //   - 中间不允许出现分号
  //   - 不允许 -- 或 /* 注释
  throw new Error("还没实现 validateSql");
}

export interface QueryOutcome {
  sql: string;
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}

export function createSeedDb(): DatabaseSync {
  // 已经给你写好了，直接用
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, city TEXT);`);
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

export function runQuery(_db: DatabaseSync, _rawSql: string): QueryOutcome {
  // TODO 2: validateSql → prepare → all() → 超过 MAX_ROWS 就 slice 并标 truncated
  throw new Error("还没实现 runQuery");
}

export function buildRegistry(_db: DatabaseSync) {
  // TODO 3: 用一个 defineTool 包出 run_sql 工具，createRegistry 返回
  throw new Error("还没实现 buildRegistry");
}

export interface AskResult {
  answer: string;
  sql: string | null;
  rows: unknown[];
  rowCount: number;
}

export function extractAskResult(_loop: { text: string; steps: { kind: string; toolName?: string; args?: unknown; result?: unknown }[] }): AskResult {
  // TODO 4: 从 steps 里倒着找最后一个 run_sql 调用，取出 sql 和 rows
  throw new Error("还没实现 extractAskResult");
}

export function createAskHandler(_opts: { db: DatabaseSync; baseUrl: string; model?: string }) {
  // TODO 5: 返回 (req,res) handler：校验 POST + question 非空 → runAgentLoop → extractAskResult → json
  return (_req: IncomingMessage, _res: ServerResponse): void => {
    throw new Error("还没实现 createAskHandler");
  };
}
