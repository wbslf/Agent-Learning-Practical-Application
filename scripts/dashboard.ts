#!/usr/bin/env node
/**
 * 训练场仪表盘：一眼看到全貌——你在哪、哪些开着、哪些卡住了。
 */
import { loadAllChecks, isUnlocked, zoneOf, zoneNumbers, ZONE_META } from "./lib/registry.ts";
import { loadProgress, completedSet, summarize } from "./lib/progress.ts";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
  magenta: "\x1b[35m",
};

const all = await loadAllChecks();
const p = loadProgress();
const done = completedSet(p);
const sum = summarize(p, all);
const zones = zoneNumbers(all);

function pad(s: string, n: number): string {
  // 中文按 2 宽计算，否则对齐会歪
  const width = [...s].reduce((w, ch) => w + (/[\u4e00-\u9fa5\u3000-\u303f]/.test(ch) ? 2 : 1), 0);
  return s + " ".repeat(Math.max(0, n - width));
}

function bar(into: number, needed: number, width = 24): string {
  const ratio = needed > 0 ? Math.min(1, into / needed) : 0;
  const f = Math.round(ratio * width);
  return `${C.green}${"█".repeat(f)}${C.gray}${"░".repeat(width - f)}${C.reset}`;
}

console.log(`
${C.bold}${C.cyan}╔══════════════════════════════════════════════════════════════════╗
║              Agent 实操训练场 · Agent Dojo                       ║
╚══════════════════════════════════════════════════════════════════╝${C.reset}

  ${C.bold}${sum.levelTitle}${C.reset}  ${C.gray}Lv.${sum.level}${C.reset}
  ${bar(sum.intoLevel, sum.needed)}  ${C.bold}${sum.xp} XP${C.reset} ${C.gray}（${sum.intoLevel}/${sum.needed}）${C.reset}

  ${C.gray}已通关 ${done.size}/${all.length} · BOSS 战 ${all.filter((c) => c.kind === "boss" && done.has(c.id)).length}/${all.filter((c) => c.kind === "boss").length}${C.reset}
`);

for (const zone of zones) {
  const zc = zoneOf(all, zone);
  if (zc.length === 0) continue;
  const meta = ZONE_META[zone] ?? { name: `Zone ${zone}`, tagline: "" };
  const zDone = zc.filter((c) => done.has(c.id)).length;
  const unlocked = isUnlocked(all, zc[0]!.id, done);
  const cleared = zDone === zc.length;

  const head = `${zone}. ${meta.name}`;
  const status = cleared
    ? `${C.green}✓ 已清区${C.reset}`
    : unlocked
      ? `${C.yellow}进行中${C.reset}`
      : `${C.gray}🔒 未解锁${C.reset}`;

  console.log(`  ${C.bold}${C.cyan}${pad(head, 16)}${C.reset} ${status}  ${C.gray}${zDone}/${zc.length}${C.reset}`);
  console.log(`  ${C.dim}${meta.tagline}${C.reset}`);

  for (const c of zc) {
    const rec = p.records[c.id];
    const isDone = done.has(c.id);
    const canRun = isUnlocked(all, c.id, done);
    const tried = rec && rec.attempts > 0 && !rec.passed;
    const seenOnly = p.seen.includes(c.id);

    let mark: string;
    if (isDone) mark = `${C.green}✓${C.reset}`;
    else if (seenOnly) mark = `${C.magenta}⊙${C.reset}`;
    else if (tried) mark = `${C.red}✗${C.reset}`;
    else if (canRun) mark = `${C.yellow}○${C.reset}`;
    else mark = `${C.gray}·${C.reset}`;

    const kind = c.kind === "boss" ? `${C.yellow}BOSS${C.reset}` : `${C.gray}考点${C.reset}`;
    const attempts = rec?.attempts && !isDone ? ` ${C.gray}试过 ${rec.attempts} 次${C.reset}` : "";
    const titleColor = isDone ? C.gray : canRun ? C.reset : C.gray;

    console.log(
      `    ${mark} ${C.bold}${c.id.padEnd(8)}${C.reset}${titleColor}${c.title}${C.reset}  ${kind} ${C.gray}${c.xp}XP${C.reset}${attempts}`,
    );
  }
  console.log("");
}

const remaining = all.filter((c) => !done.has(c.id));
// 优先推「试过但没过」的关：否则会推荐一个全新的关，而你手里明明有个卡住的，
// 结果旧问题越积越多。同一个判断在 scripts/report.ts 里也有一份（保持一致）。
const next =
  remaining.find((c) => {
    const rec = p.records[c.id];
    return rec && rec.attempts > 0 && isUnlocked(all, c.id, done);
  }) ?? remaining.find((c) => isUnlocked(all, c.id, done));
const isRetry = next !== undefined && (p.records[next.id]?.attempts ?? 0) > 0;
console.log(`${C.bold}────────────────────────────────────────────────────────────────────${C.reset}`);
if (next) {
  console.log(`\n  ${C.yellow}${isRetry ? "▶ 先把这关修通" : "▶ 下一步"}${C.reset} ${C.bold}${next.id}${C.reset} ${next.title}`);
  console.log(`    ${C.gray}${next.brief}${C.reset}`);
  console.log(`\n    ${C.cyan}npm run check ${next.id}${C.reset}   ${C.gray}验收${C.reset}`);
  console.log(`    ${C.cyan}npm run solution ${next.id} -- --peek${C.reset}   ${C.gray}卡住了看答案${C.reset}`);
  if (isRetry) {
    console.log(`    ${C.gray}已经试过 ${p.records[next.id]?.attempts} 次。想从头来：npm run reset ${next.id}${C.reset}`);
  }
} else {
  console.log(
    `\n  ${C.green}${C.bold}全部 ${all.length} 个考点已通关。${C.reset}${C.gray}你已经能自己写一个能上线的 Agent 服务了。${C.reset}`,
  );
}
console.log("");
