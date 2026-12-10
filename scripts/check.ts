#!/usr/bin/env node
/**
 * 验收 CLI。
 *
 *   npm run check           跑全部考点（跳过的会标明原因）
 *   npm run check z1-n3     只跑某一个
 *   npm run check zone-2    跑整个 Zone
 *   npm run check -- --all  忽略解锁顺序，全跑
 *   npm run check -- --retry  只跑上次没过的
 */
import { loadAllChecks, findCheck, hintUnknownId, isUnlocked, zoneOf, zoneNumbers, ZONE_META } from "./lib/registry.ts";
import { runCheck } from "./lib/checker.ts";
import { ROOT } from "./lib/paths.ts";
import { loadProgress, saveProgress, completedSet, summarize } from "./lib/progress.ts";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[36m",
  gray: "\x1b[90m",
};

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const targets = args.filter((a) => !a.startsWith("--"));

function bar(into: number, needed: number, width = 28): string {
  const ratio = needed > 0 ? Math.min(1, intoLevelSafe(into, needed)) : 0;
  const filled = Math.round(ratio * width);
  return `${C.green}${"█".repeat(filled)}${C.gray}${"░".repeat(width - filled)}${C.reset}`;
}

function intoLevelSafe(a: number, b: number): number {
  return b === 0 ? 0 : a / b;
}

async function main() {
  const all = await loadAllChecks();
  const progress = loadProgress();
  const done = completedSet(progress);

  if (all.length === 0) {
    console.error("还没有任何考点，scripts/checks/ 是空的");
    process.exit(1);
  }

  let selected = all;
  if (targets.length > 0) {
    const wanted = new Set<string>();
    for (const t of targets) {
      if (t.startsWith("zone-")) {
        const n = Number(t.slice(5));
        zoneOf(all, n).forEach((c) => wanted.add(c.id));
      } else if (findCheck(all, t)) {
        wanted.add(t);
      } else {
        console.error(hintUnknownId(all, t));
        process.exit(1);
      }
    }
    selected = all.filter((c) => wanted.has(c.id));
  }

  if (flags.has("--retry")) {
    const failedBefore = new Set(
      Object.entries(progress.records)
        .filter(([, r]) => r.attempts > 0 && !r.passed)
        .map(([k]) => k),
    );
    selected = selected.filter((c) => failedBefore.has(c.id) || !done.has(c.id));
  }

  const skipLocked = !flags.has("--all");
  const runnable: typeof selected = [];
  const skipped: typeof selected = [];

  for (const c of selected) {
    if (skipLocked && !isUnlocked(all, c.id, done)) skipped.push(c);
    else runnable.push(c);
  }

  // 保护：如果所有 files 指定的实现文件和 solutions/ 下的参考实现逐字节相同，
  // 说明你还没开始写，只是在跑我的答案。这时不计分，避免"进度虚高"。
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const isReferenceUntouched = (def: (typeof all)[number]): boolean => {
    // 只比对真正的实现文件。别漏掉 .py —— 漏了的话 Python 轨道直接抄答案也能拿分。
    const candidates = def.files.filter((f) => /\.(ts|py)$/.test(f));
    if (candidates.length === 0) return false;
    return candidates.every((f) => {
      const mine = path.join(ROOT, f);
      const ref = path.join(ROOT, "solutions", f);
      try {
        return readFileSync(mine, "utf8") === readFileSync(ref, "utf8");
      } catch {
        return false;
      }
    });
  };

  // 抄答案检测：文件与 solutions/ 逐字节相同 → 只标"看过答案"，不给 XP。
  // 允许用 --allow-reference 强制计分（你自己核对过答案、只是想验证流程时用）。
  const allowReference = flags.has("--allow-reference");
  const referenceBased = new Set<string>();
  for (const c of runnable) {
    if (!allowReference && isReferenceUntouched(c)) referenceBased.add(c.id);
  }

  if (runnable.length === 0) {
    console.log(`${C.yellow}选中的考点都还没解锁。${C.reset} 先通过所在 Zone 前面的考点，或者加 ${C.bold}--all${C.reset} 强制跑。`);
    process.exit(0);
  }

  console.log(`\n${C.bold}🎯 开跑 ${runnable.length} 个考点${C.reset}${flags.has("--all") ? `${C.dim}（已忽略解锁顺序）${C.reset}` : ""}\n`);

  let passCount = 0;
  const newlyPassed: string[] = [];

  for (const def of runnable) {
    const nowIso = new Date().toISOString();
    const rec = progress.records[def.id] ?? {
      passed: false,
      passes: 0,
      attempts: 0,
      firstPassedAt: null,
      lastAttemptAt: nowIso,
    };
    rec.attempts += 1;
    rec.lastAttemptAt = nowIso;

    process.stdout.write(
      `${C.dim}▸ ${def.id}${C.reset} ${def.title} ${C.gray}(${def.kind === "boss" ? "BOSS" : "考点"} · ${def.xp} XP)${C.reset}\n`,
    );

    const outcome = await runCheck(def, ROOT);
    const fromReference = referenceBased.has(def.id);

    if (outcome.passed && fromReference) {
      // 跑通了，但代码和参考答案一模一样：不记分，只提示
      console.log(
        `  ${C.yellow}⊙ 通过，但代码与参考答案完全相同 → 不计 XP${C.reset}\n` +
          `    ${C.gray}自己改写成能通过的样子才有分。参考实现转成"只有我看过答案"的记录。${C.reset}\n`,
      );
      if (!progress.seen.includes(def.id)) progress.seen.push(def.id);
      rec.lastGaps = undefined;
    } else if (outcome.passed) {
      passCount++;
      if (!rec.passed) {
        rec.firstPassedAt = nowIso;
        newlyPassed.push(def.id);
      }
      rec.passed = true;
      rec.passes += 1;
      // 已经通过就把旧缺口清掉，否则报告里会挂着早就修好的错误
      rec.lastGaps = undefined;
      console.log(`  ${C.green}✓ 通过${C.reset} ${C.gray}${outcome.goals.length} 个验收点 · ${outcome.durationMs}ms${C.reset}\n`);
    } else {
      const failed = outcome.goals.filter((g) => !g.ok);
      // 存下具体缺口，供 npm run report 生成可读报告
      rec.lastGaps = failed.map((g) => (g.detail ? `${g.text}\n${g.detail}` : g.text));
      console.log(`  ${C.red}✗ 未通过${C.reset} ${C.gray}${failed.length} 处缺口${C.reset}`);
      for (const g of failed) {
        console.log(`    ${C.red}·${C.reset} ${g.text}`);
        if (g.detail) {
          for (const line of g.detail.split("\n")) {
            console.log(`      ${C.gray}${line}${C.reset}`);
          }
        }
      }
      console.log("");
    }

    progress.records[def.id] = rec;
    progress.log.push({
      at: nowIso,
      text: `${def.id} ${def.title} — ${outcome.passed ? "通过" : "未通过"}`,
      ok: outcome.passed,
    });
    if (progress.log.length > 80) progress.log = progress.log.slice(-80);
    saveProgress(progress);
  }

  const summary = summarize(progress, all);
  if (newlyPassed.length > 0) {
    console.log(`${C.bold}${C.green}🎉 新通过 ${newlyPassed.length} 个：${newlyPassed.join(", ")}${C.reset}`);
  }
  console.log(
    `${C.bold}本次 ${passCount}/${runnable.length}${C.reset} 通过 · 总计 ${C.green}${summary.xp} XP${C.reset} · Lv.${summary.level} ${summary.levelTitle}`,
  );
  console.log(`${bar(summary.intoLevel, summary.needed)} ${C.gray}${summary.intoLevel}/${summary.needed} 到下一级${C.reset}`);

  if (skipped.length > 0) {
    console.log(
      `\n${C.gray}还有 ${skipped.length} 个考点没解锁，先过前面的。${skipped.slice(0, 3).map((s) => s.id).join(", ")}${skipped.length > 3 ? " …" : ""}${C.reset}`,
    );
  }

  // 解锁提示
  const doneNow = completedSet(progress);
  for (const zone of zoneNumbers(all)) {
    // Zone 0 是起点，不是「通关后解锁下一关」链条上的一环：
    // 它和 Zone 1 同时可用，所以打通它不该弹「Zone 1 已解锁」这种误导提示。
    if (zone === 0) continue;
    const zc = zoneOf(all, zone);
    if (zc.length === 0) continue;
    // 独立支线（例如 Python 轨道）不参与「解锁下一个 Zone」的提示
    if (zc.every((c) => c.requires)) continue;
    const wasLocked = zc.some((c) => !done.has(c.id));
    const nowOpen = zc.every((c) => doneNow.has(c.id));
    const next = zoneOf(all, zone + 1).filter((c) => !c.requires);
    if (nowOpen && wasLocked && next.length > 0) {
      console.log(
        `\n${C.yellow}🔓 Zone ${zone + 1}「${ZONE_META[zone + 1]?.name ?? ""}」已解锁${C.reset} ${C.gray}${ZONE_META[zone + 1]?.tagline ?? ""}${C.reset}`,
      );
    }
  }

  console.log("");
  process.exit(passCount === runnable.length ? 0 : 1);
}

main().catch((err) => {
  console.error("\n验收过程本身出错了：", err);
  process.exit(2);
});
