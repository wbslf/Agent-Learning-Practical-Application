/**
 * 验收引擎。
 *
 * 设计原则（和「学习工具」那边的打卡判定同源，但更硬）：
 * 1. **不看你说了什么，只看跑起来是什么样**。断言直接 import 你的模块、起真实 HTTP 服务、
 *    发真实请求、比对真实响应。
 * 2. **一次报全所有缺口**，而不是第一个错了就中断 —— 你才能一次修完。
 * 3. **失败信息必须可执行**：告诉你"期望什么、实际什么、大概看哪一行"，
 *    而不是甩一个 assert 堆栈。
 * 4. 断言本身有超时，卡死不会把整个 check 挂住。
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { withMockLlm } from "../../shared/mock-llm.ts";
import { runProbe, type ProbeResult } from "./py.ts";

export type GoalResult = { text: string; ok: boolean; detail?: string };

export interface CheckContext {
  /** 仓库根目录绝对路径 */
  root: string;
  /** 起一个本地 mock LLM，回调拿到 base url；退出时自动关闭 */
  mockLlm: <T>(fn: (baseUrl: string) => Promise<T>) => Promise<T>;
  /** 读文件；不存在返回 null */
  read: (relPath: string) => string | null;
  /** 文件是否存在 */
  has: (relPath: string) => boolean;
  /** 动态 import 一个 .ts 模块（相对仓库根） */
  load: <T = unknown>(relPath: string) => Promise<T>;
  /** 起一个临时 HTTP 服务并在回调结束后关闭 */
  serve: <T>(
    handler: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => unknown,
    fn: (baseUrl: string) => Promise<T>,
  ) => Promise<T>;
  /**
   * 在独立 python 进程里跑一段探针，断言失败时抛 AssertionError（会继续跑后面的验收点）。
   *
   * 探针里可以用：
   *   mod          已 import 好的学员模块
   *   ok(c, msg)   断言
   *   eq(a, b, msg)
   *   raises(fn, ValueError, msg)  返回捕获到的异常
   *   log(value)   记录中间值，结果在返回值的 logs 里（用于跨进程比对）
   */
  py: (file: string, code: string, opts?: { timeoutMs?: number; env?: Record<string, string> }) => Promise<ProbeResult>;
}

export interface Goal {
  text: string;
  test: (ctx: CheckContext) => void | Promise<void>;
}

export interface CheckDefinition {
  id: string;
  /** 对应学习工具里的节点 slug，方便你把两边对照 */
  node: string;
  zone: number;
  kind: "exercise" | "boss";
  xp: number;
  title: string;
  brief: string;
  /** 你该改哪些文件 */
  files: string[];
  hints: string[];
  /**
   * 显式前置考点。给了这个就**不再看 zone 的线性顺序**，只看这几个是否通过。
   *
   * 用途是「独立支线」：Python 轨道不该被要求先通关 18 个 TypeScript 考点。
   * 主线 Zone 2..5 依然走 zone 线性解锁，靠 zone 字段判断。
   */
  requires?: string[];
  goals: Goal[];
}

const GOAL_TIMEOUT_MS = 20_000;

export class AssertionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssertionError";
  }
}

/** 便捷断言。失败抛 AssertionError，由 runner 汇总成缺口列表。 */
export const expect = {
  ok(cond: unknown, message: string): asserts cond {
    if (!cond) throw new AssertionError(message);
  },
  equal<T>(actual: T, want: T, message: string): void {
    if (!Object.is(actual, want)) {
      throw new AssertionError(`${message}\n    期望: ${fmt(want)}\n    实际: ${fmt(actual)}`);
    }
  },
  deepEqual(actual: unknown, want: unknown, message: string): void {
    const a = stable(actual);
    const b = stable(want);
    if (a !== b) {
      throw new AssertionError(`${message}\n    期望: ${b}\n    实际: ${a}`);
    }
  },
  match(actual: string, pattern: RegExp, message: string): void {
    if (!pattern.test(actual)) {
      throw new AssertionError(`${message}\n    正则: ${pattern}\n    实际: ${truncate(actual)}`);
    }
  },
  includes(haystack: string, needle: string, message: string): void {
    if (!haystack.includes(needle)) {
      throw new AssertionError(`${message}\n    期望包含: ${needle}\n    实际: ${truncate(haystack)}`);
    }
  },
  /** HTTP 状态码断言，失败时把响应体一起打出来 */
  status(res: Response, want: number, body: string, message: string): void {
    if (res.status !== want) {
      throw new AssertionError(`${message}\n    期望状态: ${want}\n    实际状态: ${res.status}\n    响应体: ${truncate(body)}`);
    }
  },
};

function fmt(v: unknown): string {
  // JSON.stringify(NaN) 会返回 "null"，那样报错信息就成了「期望 null 实际 null」，
  // 完全看不出问题 —— 而 NaN 恰恰是 Zone 0 要反复强调的坑。这几种值必须原样打出来。
  if (typeof v === "number" && !Number.isFinite(v)) return String(v);
  if (Object.is(v, -0)) return "-0";
  if (v === undefined) return "undefined";
  if (typeof v === "function") return `[函数 ${(v as { name?: string }).name || "匿名"}]`;
  if (typeof v === "string") return JSON.stringify(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function stable(v: unknown): string {
  const seen = new WeakSet();
  const walk = (x: unknown): unknown => {
    if (x === null || typeof x !== "object") return x;
    if (seen.has(x as object)) return "[circular]";
    seen.add(x as object);
    if (Array.isArray(x)) return x.map(walk);
    return Object.fromEntries(
      Object.keys(x as Record<string, unknown>)
        .sort()
        .map((k) => [k, walk((x as Record<string, unknown>)[k])]),
    );
  };
  return JSON.stringify(walk(v));
}

function truncate(s: string, n = 400): string {
  const clean = String(s).replace(/\s+/g, " ").trim();
  return clean.length > n ? clean.slice(0, n) + "…" : clean;
}

function withTimeout<T>(p: Promise<T> | T, ms: number, label: string): Promise<T> {
  const promise = Promise.resolve(p);
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AssertionError(`${label} 超过 ${ms / 1000}s 没有结束 —— 是不是有请求没关掉、或者在等一个永远不来的响应？`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export interface CheckOutcome {
  def: CheckDefinition;
  passed: boolean;
  goals: GoalResult[];
  durationMs: number;
  thrown?: string;
}

const makeCtx = (root: string): CheckContext => ({
  root,
  read: (rel) => {
    const p = path.join(root, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  },
  has: (rel) => existsSync(path.join(root, rel)),
  load: async <T,>(rel: string): Promise<T> => {
    const full = path.join(root, rel);
    if (!existsSync(full)) {
      throw new AssertionError(`找不到模块 ${rel} —— 这个文件还不存在，先创建它`);
    }
    // 带时间戳绕过模块缓存，改完代码不用重启 check 也能生效
    return (await import(`${pathToFileURL(full).href}?v=${Date.now()}`)) as T;
  },
  mockLlm: withMockLlm,
  py: async (file, code, opts) => {
    const res = await runProbe({ root, file, code, ...opts });
    if (!res.ok) {
      // 统一包装成 AssertionError：这样才能「一次报全所有缺口」，
      // 否则 python 侧的失败会被当成运行时崩溃，直接中断整关。
      throw new AssertionError(res.detail ?? "python 探针失败（没有给出原因）");
    }
    return res;
  },
  serve: async (handler, fn) => {
    const { createServer } = await import("node:http");
    let lastHandlerError: Error | null = null;
    let clientSockets: import("node:net").Socket[] = [];
    const pending = new Set<import("node:http").ServerResponse>();

    const fail = (err: unknown) => {
      lastHandlerError = err instanceof Error ? err : new Error(String(err));
      for (const res of pending) {
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(500, {
            "content-type": "application/json; charset=utf-8",
            "x-dojo-handler-error": "1",
          });
          res.end(JSON.stringify({ error: { message: lastHandlerError.message } }));
        } else if (!res.writableEnded) {
          res.end();
        }
      }
      pending.clear();
    };

    // 用户的 handler 抛错（最常见就是"还没实现"）时不能杀掉整个进程。
    // 同步抛错走下面 try/catch；`void (async () => {...})()` 里的抛错会变成
    // unhandledRejection，所以要在这个窗口期临时接管它。
    const onUnhandled = (reason: unknown) => fail(reason);
    process.on("unhandledRejection", onUnhandled);
    process.on("uncaughtException", onUnhandled);

    const server = createServer((req, res) => {
      pending.add(res);
      res.on("close", () => pending.delete(res));
      try {
        const out = handler(req, res);
        if (out && typeof (out as Promise<unknown>).catch === "function") {
          (out as Promise<unknown>).catch(fail);
        }
      } catch (err) {
        fail(err);
      }
    });

    // SSE 场景下客户端可能一直不断开，close() 会等很久。记录所有连接以便强制收尾。
    server.on("connection", (socket) => {
      clientSockets.push(socket);
      socket.on("close", () => {
        clientSockets = clientSockets.filter((s) => s !== socket);
      });
    });

    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("临时服务拿不到端口");
    try {
      return await fn(`http://127.0.0.1:${addr.port}`);
    } finally {
      // 先温和收，再强制干掉残留 socket，避免 check 卡在 close 上
      const closed = new Promise<void>((r) => server.close(() => r()));
      const forced = setTimeout(() => {
        for (const s of clientSockets) s.destroy();
        server.closeAllConnections?.();
      }, 500);
      await closed.finally(() => clearTimeout(forced));
      process.off("unhandledRejection", onUnhandled);
      process.off("uncaughtException", onUnhandled);
      if (lastHandlerError && process.env.DOJO_DEBUG) {
        console.error("handler 抛出的原始错误：", lastHandlerError);
      }
    }
  },
});

export async function runCheck(def: CheckDefinition, root: string): Promise<CheckOutcome> {
  const started = Date.now();
  const ctx = makeCtx(root);
  const results: GoalResult[] = [];

  for (const goal of def.goals) {
    try {
      await withTimeout(goal.test(ctx), GOAL_TIMEOUT_MS, `验收点「${goal.text}」`);
      results.push({ text: goal.text, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ text: goal.text, ok: false, detail: message });
      if (!(err instanceof AssertionError)) {
        // 非断言类异常通常是语法错误 / 找不到导出 / 运行崩了，后面继续跑意义不大
        results.push({
          text: "（后续验收点被跳过：上面的错误是运行时崩溃，不是断言失败）",
          ok: false,
        });
        break;
      }
    }
  }

  return {
    def,
    passed: results.length > 0 && results.every((r) => r.ok),
    goals: results,
    durationMs: Date.now() - started,
  };
}
