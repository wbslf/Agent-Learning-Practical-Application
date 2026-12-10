/**
 * Python 探针执行器。
 *
 * 为什么不用 `python -m unittest`：那要求测试写在 .py 里，
 * 但这里的断言属于「关卡」，不属于学员的作业。学员只该看到自己的模块。
 *
 * 做法：把（驱动脚本 + 学员文件绝对路径 + 探针代码）拼成一个临时 .py，
 * 交给 python 一次性执行。探针用哨兵行把结果回传，驱动负责捕获异常。
 *
 * 两个必须处理的细节：
 *   1. Windows 默认控制台编码是 GBK，中文会炸 → 强制 PYTHONIOENCODING=utf-8。
 *   2. 探针要写临时文件而不是走命令行参数 —— 引号/换行在 Windows 上会被 shell 吃掉。
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface ProbeResult {
  ok: boolean;
  detail?: string;
  /** 探针里用 log(值) 记录的中间结果，用于跨进程比对 */
  logs: unknown[];
}

export interface RunProbeOptions {
  /** 仓库根目录 */
  root: string;
  /** 学员文件，相对仓库根，例如 zone-6/z6-n1/validate.py */
  file: string;
  /** 探针代码。可用 mod / ok / eq / raises / log */
  code: string;
  timeoutMs?: number;
  /** 额外的环境变量（比如 PYTHONHASHSEED） */
  env?: Record<string, string>;
}

const RESULT_MARK = "__DOJO_RESULT__";
const LOG_MARK = "__DOJO_LOG__";

/**
 * 驱动脚本。用 `{probe}` 占位探针代码，然后整体缩进 4 格放进 try 块。
 * 注意：探针里的断言失败必须是 AssertionError，其它异常一律算「运行崩溃」，
 * 两者在 UI 上要区分开——前者是没写对，后者是写崩了。
 */
function buildScript(studentFile: string, probe: string): string {
  const indented = probe
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => (line.trim() === "" ? "" : "    " + line))
    .join("\n");

  return `# -*- coding: utf-8 -*-
# 由 Agent Dojo 生成，一次性执行完即删除。请不要手动修改。
import importlib.util
import json
import os
import sys
import traceback

STUDENT = ${JSON.stringify(studentFile)}


def _emit(payload):
    sys.stdout.write(${JSON.stringify(RESULT_MARK)} + json.dumps(payload, ensure_ascii=False) + "\\n")
    sys.stdout.flush()


def log(value):
    """记录中间结果，供断言跨进程比对。"""
    try:
        text = json.dumps(value, ensure_ascii=False, sort_keys=True)
    except TypeError:
        text = json.dumps(repr(value), ensure_ascii=False)
    sys.stdout.write(${JSON.stringify(LOG_MARK)} + text + "\\n")
    sys.stdout.flush()


def ok(cond, msg="断言不成立"):
    if not cond:
        raise AssertionError(msg)


def eq(actual, want, msg="值不对"):
    if actual != want:
        raise AssertionError(msg + "\\n    期望: " + repr(want) + "\\n    实际: " + repr(actual))


def raises(fn, exc, msg=""):
    """断言 fn() 抛 exc，返回那个异常对象。"""
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError(
            (msg + "\\n    " if msg else "")
            + "应该抛 " + exc.__name__ + "，实际抛了 " + type(e).__name__ + ": " + str(e)
        )
    raise AssertionError(
        (msg + "\\n    " if msg else "") + "应该抛 " + exc.__name__ + "，但什么都没抛"
    )


def load_student():
    if not os.path.exists(STUDENT):
        raise AssertionError("找不到 " + STUDENT + " —— 这个文件还不存在，先创建它")
    spec = importlib.util.spec_from_file_location("dojo_student", STUDENT)
    if spec is None or spec.loader is None:
        raise AssertionError("无法加载 " + STUDENT)
    module = importlib.util.module_from_spec(spec)
    sys.modules["dojo_student"] = module
    spec.loader.exec_module(module)
    return module


try:
    mod = load_student()
${indented}
    _emit({"ok": True})
except AssertionError as e:
    _emit({"ok": False, "detail": str(e)})
except SyntaxError as e:
    _emit({"ok": False, "detail": "第 " + str(e.lineno) + " 行语法错误: " + str(e.msg)})
except SystemExit:
    _emit({"ok": False, "detail": "你的代码里调用了 sys.exit() / exit()，模块被 import 时不能退出进程"})
except NotImplementedError as e:
    _emit({"ok": False, "detail": str(e) or "这个函数还是空的（起始骨架里的 TODO 还没动）"})
except BaseException:
    _emit({"ok": False, "detail": "运行崩溃（不是断言失败，是代码本身炸了）：\\n" + traceback.format_exc(limit=6)})
`;
}

interface ExecOutcome {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
}

const PYTHON_CANDIDATES = process.env.DOJO_PYTHON
  ? [process.env.DOJO_PYTHON]
  : process.platform === "win32"
    ? ["python", "py", "python3"]
    : ["python3", "python"];

async function execPython(
  scriptPath: string,
  timeoutMs: number,
  extraEnv: Record<string, string>,
): Promise<ExecOutcome> {
  let lastErr: NodeJS.ErrnoException | null = null;

  for (const bin of PYTHON_CANDIDATES) {
    try {
      return await new Promise<ExecOutcome>((resolve) => {
        const child = spawn(bin, [scriptPath], {
          env: {
            ...process.env,
            PYTHONIOENCODING: "utf-8",
            PYTHONUTF8: "1",
            PYTHONDONTWRITEBYTECODE: "1",
            ...extraEnv,
          },
          windowsHide: true,
        });

        let stdout = "";
        let stderr = "";
        let timedOut = false;

        const timer = setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs);

        child.stdout.on("data", (c: Buffer) => {
          stdout += c.toString("utf8");
        });
        child.stderr.on("data", (c: Buffer) => {
          stderr += c.toString("utf8");
        });
        child.on("error", (err) => {
          clearTimeout(timer);
          resolve({ stdout: "", stderr: String(err), code: -1, timedOut: false });
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          resolve({ stdout, stderr, code, timedOut });
        });
      });
    } catch (e) {
      lastErr = e as NodeJS.ErrnoException;
    }
  }

  throw new Error(
    `找不到可用的 python 解释器（试过 ${PYTHON_CANDIDATES.join(", ")}）。` +
      `Python 轨道需要 Python 3.11+。如果装在非标准位置，用环境变量 DOJO_PYTHON 指定绝对路径。` +
      (lastErr ? `\n底层错误：${lastErr.message}` : ""),
  );
}

export async function runProbe(opts: RunProbeOptions): Promise<ProbeResult> {
  const abs = path.join(opts.root, opts.file);
  if (!existsSync(abs)) {
    throw new Error(`找不到 ${opts.file} —— 这个文件还不存在，先创建它`);
  }

  const dir = mkdtempSync(path.join(tmpdir(), "dojo-py-"));
  const scriptPath = path.join(dir, "probe.py");
  writeFileSync(scriptPath, buildScript(abs, opts.code), "utf8");

  try {
    const out = await execPython(scriptPath, opts.timeoutMs ?? 20_000, opts.env ?? {});

    if (out.timedOut) {
      return {
        ok: false,
        detail: `探针超过 ${(opts.timeoutMs ?? 20_000) / 1000}s 没有结束 —— 是不是 await 了一个永远不完成的任务，或者死循环了？`,
        logs: [],
      };
    }

    const logs: unknown[] = [];
    let result: { ok: boolean; detail?: string } | null = null;

    for (const rawLine of out.stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith(LOG_MARK)) {
        try {
          logs.push(JSON.parse(line.slice(LOG_MARK.length)));
        } catch {
          logs.push(line.slice(LOG_MARK.length));
        }
        continue;
      }
      if (line.startsWith(RESULT_MARK)) {
        try {
          result = JSON.parse(line.slice(RESULT_MARK.length)) as { ok: boolean; detail?: string };
        } catch {
          result = { ok: false, detail: "探针回传的结果不是合法 JSON" };
        }
      }
    }

    if (result === null) {
      const hint = [out.stderr.trim(), out.stdout.trim()].filter(Boolean).join("\n").slice(0, 600);
      return {
        ok: false,
        detail: `python 没有回传结果（退出码 ${out.code}）。常见原因：文件里有语法错误，或者模块在 import 时就抛了异常。\n${hint}`,
        logs,
      };
    }

    return { ok: result.ok, detail: result.detail, logs };
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* 临时目录清不掉不影响验收结果 */
    }
  }
}

/**
 * 找出这台机器上能用的那个 python 命令本身（"python" / "py" / "python3"）。
 *
 * execPython 内部会挨个试，但 `npm run try` 要自己起进程，得知道该用哪个名字。
 * 顺便要求 3.11+ —— 3.10 及以前 asyncio.wait_for 抛的异常类型不一样，
 * Zone 6 的验收会因此给出误导性的失败信息。
 */
let resolvedBin: string | null | undefined;

export async function resolvePython(): Promise<string | null> {
  if (resolvedBin !== undefined) return resolvedBin;
  for (const bin of PYTHON_CANDIDATES) {
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn(bin, ["-c", "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)"], {
        windowsHide: true,
        stdio: "ignore",
      });
      child.on("error", () => resolve(false));
      child.on("exit", (code) => resolve(code === 0));
    });
    if (ok) {
      resolvedBin = bin;
      return bin;
    }
  }
  resolvedBin = null;
  return null;
}

/** 探测本机 Python 版本，用于 `npm run doctor` 之类的自检。 */
export async function detectPython(): Promise<string | null> {
  const dir = mkdtempSync(path.join(tmpdir(), "dojo-pyv-"));
  const scriptPath = path.join(dir, "v.py");
  writeFileSync(scriptPath, "import sys; print('%d.%d.%d' % sys.version_info[:3])", "utf8");
  try {
    const out = await execPython(scriptPath, 10_000, {});
    const v = out.stdout.trim();
    return v || null;
  } catch {
    return null;
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
