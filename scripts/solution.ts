#!/usr/bin/env node
/**
 * 参考实现切换器。
 *
 *   npm run solution z1-n1          把参考实现拷进 zone 目录并立刻验收
 *   npm run solution z1-n1 -- --peek  只看答案，不覆盖你的文件
 *   npm run solution z1-n1 -- --diff  看你的实现和参考答案的差异
 */
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { hintUnknownId, loadAllChecks, findCheck } from "./lib/registry.ts";
import { ROOT } from "./lib/paths.ts";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith("--"));
const peek = args.includes("--peek");
const diff = args.includes("--diff");

if (!id) {
  console.log("用法：npm run solution <考点id> [-- --peek | -- --diff]");
  process.exit(1);
}

const all = await loadAllChecks();
const def = findCheck(all, id);
if (!def) {
  console.error(hintUnknownId(all, id));
  process.exit(1);
}

for (const rel of def.files) {
  const ref = path.join(ROOT, "solutions", rel);
  const mine = path.join(ROOT, rel);
  if (!existsSync(ref)) {
    console.warn(`  ⚠️  参考实现不存在：solutions/${rel}`);
    continue;
  }

  if (peek) {
    const code = readFileSync(ref, "utf8");
    console.log(`\n${"═".repeat(70)}\n  solutions/${rel}\n${"═".repeat(70)}\n`);
    const lines = code.split("\n");
    lines.forEach((l, i) => console.log(`${String(i + 1).padStart(4)} │ ${l}`));
    continue;
  }

  if (diff) {
    const res = spawnSync("git", ["diff", "--no-index", "--color=always", mine, ref], {
      cwd: ROOT,
      encoding: "utf8",
    });
    console.log(res.stdout || "（你的实现和参考答案完全一致）");
    continue;
  }

  copyFileSync(ref, mine);
  console.log(`  ✓ 已覆盖 ${rel}`);
}

if (!peek && !diff) {
  console.log("\n跑一次验收确认答案本身是通的：\n");
  const res = spawnSync(process.execPath, ["scripts/check.ts", id, "--all"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  process.exit(res.status ?? 0);
}
