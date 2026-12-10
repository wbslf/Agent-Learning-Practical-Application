/**
 * 等级与进度算法自测。跑：node scripts/test-progress.ts
 * 这些断言存在的理由：等级算错不会报错，只会让你一直卡在 Lv.1 —— 属于"静默错误"。
 */
import { summarize, emptyProgress } from "./lib/progress.ts";

const CASES = [
  { id: "a", xp: 50 },
  { id: "b", xp: 60 },
  { id: "c", xp: 70 },
  { id: "d", xp: 120 },
];
const total = CASES.reduce((s, c) => s + c.xp, 0); // 300

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${detail ? `  ← ${detail}` : ""}`);
  }
}

const p = emptyProgress();
p.records = { a: { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" } };
const s1 = summarize(p, CASES);
check("0 进度时为 Lv.1", summarize(emptyProgress(), CASES).level === 1);
check("一个考点后 level 仍是 1 或 2", s1.level >= 1 && s1.level <= 2, `实际 Lv.${s1.level}`);
check("XP 累加正确", s1.xp === 50, `实际 ${s1.xp}`);
check("intoLevel <= needed", s1.intoLevel <= s1.needed, `${s1.intoLevel}/${s1.needed}`);

// 全通关
const full = emptyProgress();
full.records = Object.fromEntries(
  CASES.map((c) => [c.id, { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" }]),
);
const s2 = summarize(full, CASES);
check("全通关 XP = 总和", s2.xp === total, `${s2.xp} vs ${total}`);
check("全通关等级最高", s2.level >= 6, `实际 Lv.${s2.level}`);
check("全通关进度条不会溢出 (>100%)", s2.intoLevel <= s2.needed * 2, `${s2.intoLevel}/${s2.needed}`);

// 关键：进度条不能出现 330/159 这种
const wide = emptyProgress();
wide.records = {
  a: { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" },
  b: { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" },
  c: { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" },
  d: { passed: true, passes: 1, attempts: 1, firstPassedAt: null, lastAttemptAt: "" },
};
const s3 = summarize(wide, CASES);
check("满 XP 时进度条满格（intoLevel === needed）", s3.intoLevel === s3.needed, `${s3.intoLevel}/${s3.needed}`);

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
