/**
 * 考点注册表：自动扫描 scripts/checks/ 下所有文件。
 * 想加一个考点，只需要新建一个文件导出 defs 数组，不用改这里。
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CheckDefinition } from "./checker.ts";
import { ROOT } from "./paths.ts";

export async function loadAllChecks(): Promise<CheckDefinition[]> {
  const dir = path.join(ROOT, "scripts", "checks");
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts")).sort();
  const all: CheckDefinition[] = [];
  for (const f of files) {
    const mod = (await import(pathToFileURL(path.join(dir, f)).href)) as { defs: CheckDefinition[] };
    if (!Array.isArray(mod.defs)) throw new Error(`${f} 没有导出 defs 数组`);
    all.push(...mod.defs);
  }
  return all.sort((a, b) => a.zone - b.zone || order(a) - order(b));
}

function order(d: CheckDefinition): number {
  // 让 boss 永远排在本 zone 最后
  return d.kind === "boss" ? 100 : Number(d.id.split("-n")[1] ?? 0);
}

export function findCheck(all: CheckDefinition[], id: string): CheckDefinition | undefined {
  return all.find((c) => c.id === id);
}

/** 线性解锁：本 zone 全部通过后，下一 zone 打开。单独给了 requires 的考点按 requires 判。 */
export function isUnlocked(all: CheckDefinition[], id: string, completed: Set<string>): boolean {
  const target = findCheck(all, id);
  if (!target) return false;
  // 独立支线（比如 Python 轨道）：只依赖显式声明的前置，不受 zone 线性顺序限制。
  // 没有这一条，你就得先通关 18 个 TypeScript 考点才能碰 Python —— 没道理。
  if (target.requires) return target.requires.every((r) => completed.has(r));
  if (target.zone === 1) return true;
  const prevZone = all.filter((c) => c.zone === target.zone - 1 && !c.requires);
  return prevZone.length > 0 && prevZone.every((c) => completed.has(c.id));
}

export function zoneOf(all: CheckDefinition[], zone: number): CheckDefinition[] {
  return all.filter((c) => c.zone === zone);
}

/**
 * Zone 的展示信息。
 *
 * tag 是标题旁边那个小徽标，只在真的需要提醒时才给：
 * Zone 0 要说清「从这里开始」，Zone 6 要说清「这是支线，不用等主线通关」。
 * 别用「requires 有没有值」去推断这件事 —— Zone 0 也有 requires（空数组），
 * 而它不是支线，它是入口。
 */
export const ZONE_META: Record<number, { name: string; tagline: string; tag?: string }> = {
  0: { name: "预备营", tagline: "零基础起点：先把「改代码 → 跑一遍 → 看输出」练熟", tag: "从这里开始" },
  1: { name: "服务端地基", tagline: "没有框架遮挡：字节怎么进来，流怎么出去" },
  2: { name: "工具契约", tagline: "让模型真的能调用你的代码，而不是假装" },
  3: { name: "检索术", tagline: "给自己的模型喂它没见过的资料，并且能溯源" },
  4: { name: "编排者", tagline: "多步任务、条件分支、中断恢复、失败隔离" },
  5: { name: "上线之路", tagline: "能观测、能评测、能被别的 Agent 当工具用" },
  6: { name: "Python 工坊", tagline: "同一套道理换个语言：类型、并发、检索，Python 的坑不一样", tag: "独立支线" },
};

/** 所有出现过的 zone，按序。dashboard / check 都靠它遍历，新增 zone 不用改两处。 */
export function zoneNumbers(all: CheckDefinition[]): number[] {
  return [...new Set(all.map((c) => c.zone))].sort((a, b) => a - b);
}

/**
 * 打错 id 的时候该说什么。
 *
 * 这件事看起来微不足道，但对零基础的人是硬卡点：他在 GLOSSARY 里看到 `z0-n1`、
 * 手抄成 `z0-1`，然后只得到一句「找不到考点：z0-1」—— 他不知道是自己抄错了，
 * 还是会话里根本没有这一关，也不知道下一步该干什么。
 *
 * 所以这里做两件事：猜他想找哪个（z0-1 → z0-n1），再把可用范围告诉他。
 * 只做「精确匹配失败」的那条路，不影响正常调用。
 */
export function hintUnknownId(all: CheckDefinition[], target: string): string {
  const lines: string[] = [`找不到考点：${target}`];

  // z0-1 / z0n1 / z0_n1 / Z0-N1 都能救回来：统一成 z<zone>-n<num> 再比。
  const loose = /^z\s*(\d+)\s*[-_ ]?\s*n?\s*(\d+)$/i.exec(target.trim());
  if (loose) {
    const guess = `z${loose[1]}-n${loose[2]}`;
    if (findCheck(all, guess)) {
      lines.push("");
      lines.push(`是不是想打 ${guess}？  →  npm run try ${guess}   （先跑一遍看输出）`);
      return lines.join("\n");
    }
  }

  // zone-9 这种：告诉他到底有哪几个 Zone。
  if (/^zone-/i.test(target.trim())) {
    lines.push("");
    lines.push(`可用的 Zone：${zoneNumbers(all).map((n) => `zone-${n}`).join(" / ")}`);
    return lines.join("\n");
  }

  lines.push("");
  lines.push(`全部考点都在里面：npm run dojo`);
  lines.push(`零基础从这关开始：npm run try z0-n1`);
  return lines.join("\n");
}
