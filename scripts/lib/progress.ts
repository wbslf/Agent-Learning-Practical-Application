/**
 * 进度存档。和「学习工具」一样用 JSON 落盘，但它只记录：
 *   哪些考点通过了、试过几次、第一次通过的时间。
 * 不记录 XP 的"来源明细"——因为 XP 是考点的固定值，重算即可，不需要存。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, PROGRESS_FILE } from "./paths.ts";

export interface CheckRecord {
  passed: boolean;
  /** 通过次数（重复跑会累加，但 XP 只算一次） */
  passes: number;
  /** 尝试次数 */
  attempts: number;
  firstPassedAt: string | null;
  lastAttemptAt: string;
  /**
   * 最近一次失败的具体缺口（含断言的详细说明）。
   *
   * 为什么要存下来：`npm run check` 的屏幕输出会滚走，而 HTML 报告需要
   * 说清「我卡在哪、为什么」。只存 passed:false 的报告等于什么都没说。
   * 通过后清空，避免报告里挂着已经修好的旧错误。
   */
  lastGaps?: string[];
}

export interface Progress {
  version: 1;
  player: string;
  records: Record<string, CheckRecord>;
  /** 只"看过答案"、没有真正自己写过的考点 */
  seen: string[];
  /** 冒险日志，保留最近 80 条 */
  log: { at: string; text: string; ok: boolean }[];
}

export function emptyProgress(): Progress {
  return { version: 1, player: "见习术士", records: {}, seen: [], log: [] };
}

export function loadProgress(): Progress {
  if (!existsSync(PROGRESS_FILE)) return emptyProgress();
  try {
    const raw = JSON.parse(readFileSync(PROGRESS_FILE, "utf8")) as Partial<Progress>;
    if (!raw || typeof raw !== "object") return emptyProgress();
    return {
      version: 1,
      player: raw.player ?? "见习术士",
      records: raw.records ?? {},
      seen: Array.isArray(raw.seen) ? raw.seen : [],
      log: Array.isArray(raw.log) ? raw.log.slice(-80) : [],
    };
  } catch {
    // 存档坏了不要让整个工具挂掉：回到空档，但要保留原文件备查
    const backup = PROGRESS_FILE + ".broken-" + Date.now();
    try {
      renameSync(PROGRESS_FILE, backup);
      console.warn(`⚠️  progress.json 解析失败，已备份到 ${path.basename(backup)}，本次从空档开始`);
    } catch {
      /* ignore */
    }
    return emptyProgress();
  }
}

export function saveProgress(p: Progress): void {
  mkdirSync(DATA_DIR, { recursive: true });
  // 原子写：先写 tmp 再 rename。中途断电不会留下半个 JSON。
  const tmp = path.join(DATA_DIR, `.progress-${process.pid}.tmp`);
  writeFileSync(tmp, JSON.stringify(p, null, 2) + "\n", "utf8");
  renameSync(tmp, PROGRESS_FILE);
}

export function completedSet(p: Progress): Set<string> {
  return new Set(Object.entries(p.records).filter(([, r]) => r.passed).map(([k]) => k));
}

export interface XpSummary {
  xp: number;
  level: number;
  levelTitle: string;
  intoLevel: number;
  needed: number;
}

const TITLES = [
  "初入副本的学徒",
  "能写出可运行代码的实习工",
  "看得懂报错的工程师",
  "能把模型接进服务的人",
  "能让 Agent 循环起来的术士",
  "能溯源、可评测的构建者",
  "能把系统交给别人的负责人",
  "能在生产上活下来的人",
];

export function summarize(p: Progress, all: { id: string; xp: number }[]): XpSummary {
  const done = completedSet(p);
  const xp = all.filter((c) => done.has(c.id)).reduce((s, c) => s + c.xp, 0);

  // 门槛是"累计 XP"的绝对阈值：Lv.1 从 0 起，到第 1 个阈值升到 Lv.2。
  // 升级所需 = 当前等级的阈值区间宽度。
  const t = thresholds(all);
  const maxLevel = t.length + 1; // 阈值数 + 1 = 最高等级
  let level = 1;
  for (let i = 0; i < t.length; i++) {
    if (xp >= (t[i] as number)) level = i + 2;
  }
  const levelStart = level === 1 ? 0 : (t[level - 2] as number);

  // 满级：进度条显示满格，否则玩家会以为"还差一点才能升级"，但其实没有下一级
  if (level >= maxLevel) {
    return {
      xp,
      level,
      levelTitle: TITLES[Math.min(level - 1, TITLES.length - 1)] as string,
      intoLevel: 1,
      needed: 1,
    };
  }

  const levelEnd = t[level - 1] as number;
  return {
    xp,
    level,
    levelTitle: TITLES[Math.min(level - 1, TITLES.length - 1)] as string,
    intoLevel: xp - levelStart,
    needed: Math.max(1, levelEnd - levelStart),
  };
}

/** 累计 XP 的升级阈值。按总量比例切，这样加考点不会让门槛失真。 */
function thresholds(all: { xp: number }[]): number[] {
  const total = all.reduce((s, c) => s + c.xp, 0) || 1000;
  const ratios = [0.12, 0.26, 0.42, 0.58, 0.74, 0.88];
  return ratios.map((r) => Math.round(total * r));
}
